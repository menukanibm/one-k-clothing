import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { isStaffRole, PERMISSIONS } from '@/lib/permissions';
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
        rm.ReplacementVariantID,
        rpv.Size AS ReplacementSize,
        rpv.Color AS ReplacementColor,
        rpv.SKU AS ReplacementSKU,
        rp.ProductName AS ReplacementProductName,
        rm.ResolutionNote,
        rm.ProcessedAt,
        rq.FullName AS RequestedByName
      FROM dbo.ReturnsExchanges r
      INNER JOIN dbo.Orders o ON r.OrderID = o.OrderID
      LEFT JOIN dbo.Users cu ON o.CustomerID = cu.UserID
      LEFT JOIN dbo.Users ap ON r.ApprovedBy = ap.UserID
      INNER JOIN dbo.ProductVariants pv ON r.VariantID = pv.VariantID
      INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
      LEFT JOIN dbo.ReturnMeta rm ON r.ReturnID = rm.ReturnID
      LEFT JOIN dbo.ProductVariants rpv ON rm.ReplacementVariantID = rpv.VariantID
      LEFT JOIN dbo.Products rp ON rpv.ProductID = rp.ProductID
      LEFT JOIN dbo.Users rq ON rm.RequestedBy = rq.UserID
      ${whereSql}
      ORDER BY
        CASE WHEN r.Status = 'Pending' THEN 0 ELSE 1 END,
        r.RequestDate DESC,
        r.ReturnID DESC
    `);

    return NextResponse.json({ returns: res.recordset });
  } catch (err) {
    console.error('Returns GET error:', err.message);
    return jsonError('Failed to load returns and exchanges.', 500);
  }
}

export async function POST(request) {
  const { user, error } = await requireAuth(request, PERMISSIONS.REQUEST_RETURN);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const orderId = parsePositiveInt(body.orderId);
    const variantId = parsePositiveInt(body.variantId);
    const quantity = parsePositiveInt(body.quantity);
    const returnType = body.returnType === 'Exchange' ? 'Exchange' : 'Return';
    const reason = String(body.reason || '').trim().slice(0, 255);
    const replacementVariantId =
      returnType === 'Exchange' && body.replacementVariantId
        ? parsePositiveInt(body.replacementVariantId)
        : null;

    if (!orderId || !variantId || !quantity) {
      return jsonError('Order ID, item variant, and positive quantity are required.', 400);
    }
    if (!reason) {
      return jsonError('Please provide a reason for the return or exchange.', 400);
    }
    if (returnType === 'Exchange' && !replacementVariantId) {
      return jsonError('Please choose a replacement item/variant for an exchange.', 400);
    }

    const created = await withTransaction(async (tx) => {
      const orderRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .query('SELECT OrderID, CustomerID, OrderStatus FROM dbo.Orders WITH (UPDLOCK, ROWLOCK) WHERE OrderID = @OrderID');

      const order = orderRes.recordset[0];
      if (!order) throw createHttpError('Order not found.', 404);

      if (!isStaffRole(user.RoleName) && order.CustomerID !== user.UserID) {
        throw createHttpError('You can only request returns for your own orders.', 403);
      }
      if (order.OrderStatus === 'Cancelled') {
        throw createHttpError('Cannot request a return for a cancelled order.', 400);
      }

      // Check purchased quantity for this variant on this order
      const boughtRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .input('VariantID', sql.Int, variantId)
        .query(`
          SELECT ISNULL(SUM(Quantity), 0) AS BoughtQty
          FROM dbo.OrderItems
          WHERE OrderID = @OrderID AND VariantID = @VariantID
        `);
      const boughtQty = Number(boughtRes.recordset[0]?.BoughtQty || 0);
      if (boughtQty <= 0) {
        throw createHttpError('That item was not part of the specified order.', 400);
      }

      // Check already approved + pending return quantity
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
          `Return quantity exceeds eligible balance. Bought: ${boughtQty}, already returned/pending: ${usedQty}, remaining eligible: ${Math.max(
            0,
            remaining
          )}.`,
          409
        );
      }

      // Validate replacement variant exists for exchange
      if (replacementVariantId) {
        const repRes = await new sql.Request(tx)
          .input('VariantID', sql.Int, replacementVariantId)
          .query(`
            SELECT pv.VariantID, pv.StockQty, p.ProductName, p.IsActive
            FROM dbo.ProductVariants pv
            INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
            WHERE pv.VariantID = @VariantID
          `);
        const rep = repRes.recordset[0];
        if (!rep || !rep.IsActive) {
          throw createHttpError('Selected replacement variant is not available.', 404);
        }
      }

      const insRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .input('VariantID', sql.Int, variantId)
        .input('Quantity', sql.Int, quantity)
        .input('ReturnType', sql.NVarChar(20), returnType)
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

      return { ...ret, ReplacementVariantID: replacementVariantId };
    });

    return NextResponse.json({ returnRequest: created }, { status: 201 });
  } catch (err) {
    console.error('Returns POST error:', err.message);
    const mapped = mapSqlError(err, 'Failed to submit return request.');
    return jsonError(mapped.message, mapped.status);
  }
}
