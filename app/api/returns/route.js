import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { isStaffRole, PERMISSIONS } from '@/lib/permissions';
import {
  calculatePaidAmountForItem,
  EXCHANGE_WINDOW_DAYS,
  isHygieneRestrictedCategory,
  isWithinExchangeWindow,
} from '@/lib/exchanges';
import { roundMoney } from '@/lib/format';
import { createHttpError, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  const { user, error } = await requireAuth(request, PERMISSIONS.REQUEST_RETURN);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || '';
    const isStaff = isStaffRole(user.RoleName);

    const pool = await getPool();
    const req = pool.request();
    const where = [];

    if (!isStaff) {
      req.input('CustomerID', sql.Int, user.UserID);
      where.push('o.CustomerID = @CustomerID');
    }
    if (['Pending', 'Approved', 'Rejected'].includes(status)) {
      req.input('Status', sql.NVarChar(20), status);
      where.push('r.Status = @Status');
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const res = await req.query(`
      SELECT
        r.ReturnID,
        r.OrderID,
        r.VariantID,
        r.Quantity,
        r.ReturnType,
        r.Reason,
        r.Status,
        r.ApprovedBy,
        r.RequestDate,
        o.OrderDate,
        o.OrderType,
        o.OrderStatus,
        o.CustomerID,
        cu.FullName AS CustomerName,
        ap.FullName AS ApprovedByName,
        pv.Size,
        pv.Color,
        pv.SKU,
        p.ProductID,
        p.ProductName,
        c.CategoryName,
        COALESCE(ed.ReplacementVariantID, rm.ReplacementVariantID) AS ReplacementVariantID,
        rpv.Size AS ReplacementSize,
        rpv.Color AS ReplacementColor,
        rpv.SKU AS ReplacementSKU,
        rp.ProductName AS ReplacementProductName,
        rp.SellingPrice AS ReplacementCurrentPrice,
        ed.OriginalPaidAmount,
        ed.ReplacementAmount,
        ed.PriceDifference,
        ed.DifferencePaymentMethod,
        ISNULL(ed.IsDefective, 0) AS IsDefective,
        ed.DefectiveNote,
        md.FullName AS MarkedDefectiveByName,
        rm.ResolutionNote,
        rm.ProcessedAt,
        rq.FullName AS RequestedByName
      FROM dbo.ReturnsExchanges r
      INNER JOIN dbo.Orders o ON r.OrderID = o.OrderID
      LEFT JOIN dbo.Users cu ON o.CustomerID = cu.UserID
      LEFT JOIN dbo.Users ap ON r.ApprovedBy = ap.UserID
      INNER JOIN dbo.ProductVariants pv ON r.VariantID = pv.VariantID
      INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
      INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
      LEFT JOIN dbo.ReturnMeta rm ON r.ReturnID = rm.ReturnID
      LEFT JOIN dbo.ExchangeDetails ed ON r.ReturnID = ed.ReturnID
      LEFT JOIN dbo.ProductVariants rpv ON COALESCE(ed.ReplacementVariantID, rm.ReplacementVariantID) = rpv.VariantID
      LEFT JOIN dbo.Products rp ON rpv.ProductID = rp.ProductID
      LEFT JOIN dbo.Users rq ON rm.RequestedBy = rq.UserID
      LEFT JOIN dbo.Users md ON ed.MarkedDefectiveBy = md.UserID
      ${whereSql}
      ORDER BY
        CASE WHEN r.Status = 'Pending' THEN 0 ELSE 1 END,
        r.RequestDate DESC,
        r.ReturnID DESC
    `);

    const rows = res.recordset.map((row) => ({
      ...row,
      IsHygieneRestricted: isHygieneRestrictedCategory(row.CategoryName),
    }));

    return NextResponse.json({ returns: rows });
  } catch (err) {
    console.error('Exchanges GET error:', err.message);
    return jsonError('Failed to load exchange requests.', 500);
  }
}

export async function POST(request) {
  const { user, error } = await requireAuth(request, PERMISSIONS.REQUEST_RETURN);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const rawType = String(body.returnType || 'Exchange').trim();

    // STRICT server-side Exchanges-Only rule: reject Return/Refund requests
    if (rawType.toLowerCase() !== 'exchange') {
      return jsonError(
        'Returns and refunds are not accepted. ONE-K operates an Exchanges Only policy (equal or higher value within 7 days).',
        400
      );
    }

    const orderId = parsePositiveInt(body.orderId);
    const variantId = parsePositiveInt(body.variantId);
    const quantity = parsePositiveInt(body.quantity);
    const reason = String(body.reason || '').trim().slice(0, 255);
    const replacementVariantId = parsePositiveInt(body.replacementVariantId);
    const rawDiffPayMethod = body.differencePaymentMethod
      ? String(body.differencePaymentMethod).trim()
      : '';
    const isStaff = isStaffRole(user.RoleName);

    // Only staff can mark an item as defective on arrival
    const isDefective = isStaff && Boolean(body.isDefective);
    const defectiveNote = isDefective
      ? String(body.defectiveNote || '').trim().slice(0, 255) || null
      : null;

    if (!orderId || !variantId || !quantity) {
      return jsonError('Order ID, item variant, and positive quantity are required.', 400);
    }
    if (!reason) {
      return jsonError('Please provide a reason for the exchange.', 400);
    }
    if (!replacementVariantId) {
      return jsonError('Please choose a replacement item/variant for the exchange.', 400);
    }
    if (rawDiffPayMethod && !['Cash', 'Card'].includes(rawDiffPayMethod)) {
      return jsonError('Price difference payment method must be Cash or Card.', 400);
    }

    const created = await withTransaction(async (tx) => {
      const orderRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .query(`
          SELECT OrderID, CustomerID, OrderType, OrderDate, SubTotal, Discount, TotalAmount, OrderStatus
          FROM dbo.Orders WITH (UPDLOCK, ROWLOCK)
          WHERE OrderID = @OrderID
        `);

      const order = orderRes.recordset[0];
      if (!order) throw createHttpError('Order not found.', 404);

      if (!isStaff && order.CustomerID !== user.UserID) {
        throw createHttpError('You can only request exchanges for your own orders.', 403);
      }
      if (order.OrderStatus === 'Cancelled') {
        throw createHttpError('Cannot request an exchange for a cancelled order.', 400);
      }

      // 7-day window check
      // Note: OrderMeta does not store DeliveredAt yet, so OrderDate is used for both In-Store and Online.
      if (!isWithinExchangeWindow(order.OrderDate)) {
        throw createHttpError(
          `The ${EXCHANGE_WINDOW_DAYS}-day exchange window has expired for this order (order date: ${new Date(
            order.OrderDate
          ).toISOString().slice(0, 10)}).`,
          400
        );
      }

      // Purchased quantity & historical UnitPrice + Category of returned item
      const boughtRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .input('VariantID', sql.Int, variantId)
        .query(`
          SELECT
            SUM(oi.Quantity) AS BoughtQty,
            SUM(oi.Quantity * oi.UnitPrice) AS BoughtGross,
            MAX(p.ProductName) AS ProductName,
            MAX(c.CategoryName) AS CategoryName
          FROM dbo.OrderItems oi
          INNER JOIN dbo.ProductVariants pv ON oi.VariantID = pv.VariantID
          INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
          INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
          WHERE oi.OrderID = @OrderID AND oi.VariantID = @VariantID
        `);

      const boughtRow = boughtRes.recordset[0];
      const boughtQty = Number(boughtRow?.BoughtQty || 0);
      if (boughtQty <= 0) {
        throw createHttpError('That item was not part of the specified order.', 400);
      }

      // Hygiene category check (Accessories & Makeup) — blocked unless staff marks defective on arrival
      if (isHygieneRestrictedCategory(boughtRow.CategoryName) && !isDefective) {
        throw createHttpError(
          `For hygiene reasons, items in "${boughtRow.CategoryName}" cannot be exchanged unless inspected and marked as defective on arrival by store staff.`,
          400
        );
      }

      // Check already approved + pending quantity for this order & variant
      const usedRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .input('VariantID', sql.Int, variantId)
        .query(`
          SELECT ISNULL(SUM(Quantity), 0) AS UsedQty
          FROM dbo.ReturnsExchanges
          WHERE OrderID = @OrderID AND VariantID = @VariantID AND Status IN ('Pending', 'Approved')
        `);
      const usedQty = Number(usedRes.recordset[0]?.UsedQty || 0);
      const remaining = boughtQty - usedQty;

      if (quantity > remaining) {
        throw createHttpError(
          `Exchange quantity exceeds eligible balance. Bought: ${boughtQty}, already exchanged/pending: ${usedQty}, remaining eligible: ${Math.max(
            0,
            remaining
          )}.`,
          409
        );
      }

      // Load authoritative replacement variant & current SellingPrice from DB
      const repRes = await new sql.Request(tx)
        .input('VariantID', sql.Int, replacementVariantId)
        .query(`
          SELECT pv.VariantID, pv.StockQty, p.ProductName, p.SellingPrice, p.IsActive
          FROM dbo.ProductVariants pv
          INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
          WHERE pv.VariantID = @VariantID
        `);
      const rep = repRes.recordset[0];
      if (!rep || !rep.IsActive) {
        throw createHttpError('Selected replacement variant is not available.', 404);
      }
      if (Number(rep.StockQty) < quantity) {
        throw createHttpError(
          `Insufficient stock for replacement "${rep.ProductName}". Available: ${rep.StockQty}, requested: ${quantity}.`,
          409
        );
      }

      // Server-side paid value calculation (after order-level discount!)
      const avgUnitPaidBeforeDisc = Number(boughtRow.BoughtGross) / boughtQty;
      const originalPaidAmount = calculatePaidAmountForItem({
        orderSubTotal: order.SubTotal,
        orderDiscount: order.Discount,
        unitPrice: avgUnitPaidBeforeDisc,
        quantity,
      });
      const replacementAmount = roundMoney(Number(rep.SellingPrice) * quantity);

      if (replacementAmount + 0.001 < originalPaidAmount) {
        throw createHttpError(
          `Exchanges must be for equal or higher value. Paid for original item (after discount): Rs. ${originalPaidAmount.toFixed(
            2
          )}, selected replacement value: Rs. ${replacementAmount.toFixed(2)}.`,
          400
        );
      }

      const priceDifference = roundMoney(Math.max(0, replacementAmount - originalPaidAmount));
      let differencePaymentMethod = null;
      if (priceDifference > 0) {
        if (!['Cash', 'Card'].includes(rawDiffPayMethod)) {
          throw createHttpError(
            `Please select how the price difference of Rs. ${priceDifference.toFixed(
              2
            )} will be paid (Cash or Card).`,
            400
          );
        }
        differencePaymentMethod = rawDiffPayMethod;
      }

      const insRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .input('VariantID', sql.Int, variantId)
        .input('Quantity', sql.Int, quantity)
        .input('ReturnType', sql.NVarChar(20), 'Exchange')
        .input('Reason', sql.NVarChar(255), reason)
        .query(`
          INSERT INTO dbo.ReturnsExchanges (OrderID, VariantID, Quantity, ReturnType, Reason, Status)
          OUTPUT INSERTED.*
          VALUES (@OrderID, @VariantID, @Quantity, @ReturnType, @Reason, 'Pending')
        `);
      const ret = insRes.recordset[0];

      await new sql.Request(tx)
        .input('ReturnID', sql.Int, ret.ReturnID)
        .input('ReplacementVariantID', sql.Int, replacementVariantId)
        .input('RequestedBy', sql.Int, user.UserID)
        .query(`
          INSERT INTO dbo.ReturnMeta (ReturnID, ReplacementVariantID, RequestedBy)
          VALUES (@ReturnID, @ReplacementVariantID, @RequestedBy)
        `);

      await new sql.Request(tx)
        .input('ReturnID', sql.Int, ret.ReturnID)
        .input('ReplacementVariantID', sql.Int, replacementVariantId)
        .input('Quantity', sql.Int, quantity)
        .input('OriginalPaidAmount', sql.Decimal(10, 2), originalPaidAmount)
        .input('ReplacementAmount', sql.Decimal(10, 2), replacementAmount)
        .input('PriceDifference', sql.Decimal(10, 2), priceDifference)
        .input('DifferencePaymentMethod', sql.NVarChar(20), differencePaymentMethod)
        .input('IsDefective', sql.Bit, isDefective ? 1 : 0)
        .input('DefectiveNote', sql.NVarChar(255), defectiveNote)
        .input('MarkedDefectiveBy', sql.Int, isDefective ? user.UserID : null)
        .query(`
          INSERT INTO dbo.ExchangeDetails (
            ReturnID, ReplacementVariantID, Quantity,
            OriginalPaidAmount, ReplacementAmount, PriceDifference,
            DifferencePaymentMethod, IsDefective, DefectiveNote, MarkedDefectiveBy
          )
          VALUES (
            @ReturnID, @ReplacementVariantID, @Quantity,
            @OriginalPaidAmount, @ReplacementAmount, @PriceDifference,
            @DifferencePaymentMethod, @IsDefective, @DefectiveNote, @MarkedDefectiveBy
          )
        `);

      return {
        ...ret,
        ReplacementVariantID: replacementVariantId,
        OriginalPaidAmount: originalPaidAmount,
        ReplacementAmount: replacementAmount,
        PriceDifference: priceDifference,
        DifferencePaymentMethod: differencePaymentMethod,
        IsDefective: isDefective,
      };
    });

    return NextResponse.json({ returnRequest: created }, { status: 201 });
  } catch (err) {
    console.error('Exchange POST error:', err.message);
    const mapped = mapSqlError(err, 'Failed to submit exchange request.');
    return jsonError(mapped.message, mapped.status);
  }
}
