import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { sql, withTransaction } from '@/lib/db';
import { PERMISSIONS } from '@/lib/permissions';
import {
  calculatePaidAmountForItem,
  isHygieneRestrictedCategory,
} from '@/lib/exchanges';
import { roundMoney } from '@/lib/format';
import { createHttpError, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

export async function PATCH(request, { params }) {
  const { user, error } = await requireAuth(request, PERMISSIONS.APPROVE_RETURN);
  if (error) return error;

  const { id } = await params;
  const returnId = parsePositiveInt(id);
  if (!returnId) return jsonError('Invalid exchange ID.', 400);

  try {
    const body = await request.json().catch(() => ({}));
    const action =
      body.action === 'Approve'
        ? 'Approved'
        : body.action === 'Reject'
        ? 'Rejected'
        : null;
    const resolutionNote = String(body.resolutionNote || '').trim().slice(0, 255);
    const bodyReplacementId = body.replacementVariantId
      ? parsePositiveInt(body.replacementVariantId)
      : null;
    const bodyDiffPayMethod = body.differencePaymentMethod
      ? String(body.differencePaymentMethod).trim()
      : '';
    const bodyIsDefective =
      typeof body.isDefective === 'boolean' ? body.isDefective : null;
    const bodyDefectiveNote = body.defectiveNote
      ? String(body.defectiveNote).trim().slice(0, 255)
      : null;

    if (!action) {
      return jsonError('Action must be "Approve" or "Reject".', 400);
    }
    if (bodyDiffPayMethod && !['Cash', 'Card'].includes(bodyDiffPayMethod)) {
      return jsonError('Difference payment method must be Cash or Card.', 400);
    }

    const updated = await withTransaction(async (tx) => {
      const rRes = await new sql.Request(tx)
        .input('ReturnID', sql.Int, returnId)
        .query(`
          SELECT
            r.ReturnID,
            r.OrderID,
            r.VariantID,
            r.Quantity,
            r.ReturnType,
            r.Reason,
            r.Status,
            o.SubTotal AS OrderSubTotal,
            o.Discount AS OrderDiscount,
            c.CategoryName,
            COALESCE(ed.ReplacementVariantID, rm.ReplacementVariantID) AS ReplacementVariantID,
            ed.ReturnID AS HasExchangeDetails,
            ed.DifferencePaymentMethod,
            ISNULL(ed.IsDefective, 0) AS IsDefective,
            ed.DefectiveNote,
            ed.MarkedDefectiveBy
          FROM dbo.ReturnsExchanges r WITH (UPDLOCK, ROWLOCK)
          INNER JOIN dbo.Orders o ON r.OrderID = o.OrderID
          INNER JOIN dbo.ProductVariants pv ON r.VariantID = pv.VariantID
          INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
          INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
          LEFT JOIN dbo.ReturnMeta rm WITH (UPDLOCK, ROWLOCK) ON r.ReturnID = rm.ReturnID
          LEFT JOIN dbo.ExchangeDetails ed WITH (UPDLOCK, ROWLOCK) ON r.ReturnID = ed.ReturnID
          WHERE r.ReturnID = @ReturnID
        `);

      const current = rRes.recordset[0];
      if (!current) throw createHttpError('Exchange request not found.', 404);

      if (current.Status !== 'Pending') {
        throw createHttpError(
          `This request has already been ${current.Status.toLowerCase()} and cannot be processed again.`,
          409
        );
      }

      // STRICT Exchanges-Only rule: reject approval of any pending legacy Return request
      if (action === 'Approved' && current.ReturnType !== 'Exchange') {
        throw createHttpError(
          'Returns and refunds are no longer accepted under our Exchanges Only policy. Please reject this legacy return request or create an Exchange instead.',
          400
        );
      }

      const replacementVariantId =
        bodyReplacementId || current.ReplacementVariantID || null;
      const effectiveIsDefective =
        bodyIsDefective !== null ? bodyIsDefective : Boolean(current.IsDefective);
      const effectiveDefectiveNote =
        bodyDefectiveNote !== null ? bodyDefectiveNote : current.DefectiveNote || null;

      if (action === 'Approved') {
        if (!replacementVariantId) {
          throw createHttpError(
            'A replacement variant is required to approve an exchange.',
            400
          );
        }

        // Hygiene category check unless marked defective on arrival by staff
        if (
          isHygieneRestrictedCategory(current.CategoryName) &&
          !effectiveIsDefective
        ) {
          throw createHttpError(
            `Cannot approve exchange for hygiene-restricted category "${current.CategoryName}" unless marked as defective on arrival by staff.`,
            400
          );
        }

        // Recalculate paid value (after discounts) vs current replacement SellingPrice
        const boughtRes = await new sql.Request(tx)
          .input('OrderID', sql.Int, current.OrderID)
          .input('VariantID', sql.Int, current.VariantID)
          .query(`
            SELECT SUM(Quantity) AS BoughtQty, SUM(Quantity * UnitPrice) AS BoughtGross
            FROM dbo.OrderItems
            WHERE OrderID = @OrderID AND VariantID = @VariantID
          `);
        const boughtQty = Number(boughtRes.recordset[0]?.BoughtQty || 0);
        const boughtGross = Number(boughtRes.recordset[0]?.BoughtGross || 0);
        const avgUnitPrice = boughtQty > 0 ? boughtGross / boughtQty : 0;

        const originalPaidAmount = calculatePaidAmountForItem({
          orderSubTotal: current.OrderSubTotal,
          orderDiscount: current.OrderDiscount,
          unitPrice: avgUnitPrice,
          quantity: current.Quantity,
        });

        const repRes = await new sql.Request(tx)
          .input('VariantID', sql.Int, replacementVariantId)
          .query(`
            SELECT pv.VariantID, pv.StockQty, p.ProductName, p.SellingPrice, p.IsActive
            FROM dbo.ProductVariants pv WITH (UPDLOCK, ROWLOCK)
            INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
            WHERE pv.VariantID = @VariantID
          `);
        const rep = repRes.recordset[0];
        if (!rep || !rep.IsActive) {
          throw createHttpError('Selected replacement item is no longer active.', 404);
        }

        const replacementAmount = roundMoney(
          Number(rep.SellingPrice) * Number(current.Quantity)
        );
        if (replacementAmount + 0.001 < originalPaidAmount) {
          throw createHttpError(
            `Exchanges must be for equal or higher value. Paid (after discount): Rs. ${originalPaidAmount.toFixed(
              2
            )}, replacement value: Rs. ${replacementAmount.toFixed(2)}.`,
            400
          );
        }

        const priceDifference = roundMoney(
          Math.max(0, replacementAmount - originalPaidAmount)
        );
        const effectivePayMethod =
          priceDifference > 0
            ? bodyDiffPayMethod || current.DifferencePaymentMethod || null
            : null;

        if (priceDifference > 0 && !['Cash', 'Card'].includes(effectivePayMethod)) {
          throw createHttpError(
            `Confirm how the price difference of Rs. ${priceDifference.toFixed(
              2
            )} was paid (Cash or Card) before approving this exchange.`,
            400
          );
        }

        // 1. Conditional deduct on replacement variant first so overselling rolls back cleanly
        const deduct = await new sql.Request(tx)
          .input('VariantID', sql.Int, replacementVariantId)
          .input('Qty', sql.Int, current.Quantity)
          .query(`
            UPDATE dbo.ProductVariants
            SET StockQty = StockQty - @Qty
            OUTPUT INSERTED.StockQty
            WHERE VariantID = @VariantID AND StockQty >= @Qty
          `);

        if (!deduct.recordset[0]) {
          throw createHttpError(
            `Insufficient stock for replacement "${rep.ProductName}". Exchange could not be approved.`,
            409
          );
        }

        // 2. Restore original exchanged variant stock
        await new sql.Request(tx)
          .input('VariantID', sql.Int, current.VariantID)
          .input('Qty', sql.Int, current.Quantity)
          .query(`
            UPDATE dbo.ProductVariants
            SET StockQty = StockQty + @Qty
            WHERE VariantID = @VariantID
          `);

        // 3. Write BOTH InventoryLogs rows
        await new sql.Request(tx)
          .input('VariantID', sql.Int, current.VariantID)
          .input('ChangeType', sql.NVarChar(30), 'Return')
          .input('QuantityChanged', sql.Int, current.Quantity)
          .input(
            'Reason',
            sql.NVarChar(255),
            `Exchange #EX-${current.ReturnID} item received back (Order #OK-${String(
              current.OrderID
            ).padStart(5, '0')})`
          )
          .input('UpdatedBy', sql.Int, user.UserID)
          .query(`
            INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
            VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
          `);

        await new sql.Request(tx)
          .input('VariantID', sql.Int, replacementVariantId)
          .input('ChangeType', sql.NVarChar(30), 'Sale')
          .input('QuantityChanged', sql.Int, -current.Quantity)
          .input(
            'Reason',
            sql.NVarChar(255),
            `Exchange #EX-${current.ReturnID} replacement issued (Order #OK-${String(
              current.OrderID
            ).padStart(5, '0')})${
              priceDifference > 0
                ? ` · Diff Rs. ${priceDifference.toFixed(2)} (${effectivePayMethod})`
                : ''
            }`
          )
          .input('UpdatedBy', sql.Int, user.UserID)
          .query(`
            INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
            VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
          `);

        // 4. Persist/update ExchangeDetails atomically
        if (current.HasExchangeDetails) {
          await new sql.Request(tx)
            .input('ReturnID', sql.Int, returnId)
            .input('ReplacementVariantID', sql.Int, replacementVariantId)
            .input('OriginalPaidAmount', sql.Decimal(10, 2), originalPaidAmount)
            .input('ReplacementAmount', sql.Decimal(10, 2), replacementAmount)
            .input('PriceDifference', sql.Decimal(10, 2), priceDifference)
            .input('DifferencePaymentMethod', sql.NVarChar(20), effectivePayMethod)
            .input('IsDefective', sql.Bit, effectiveIsDefective ? 1 : 0)
            .input('DefectiveNote', sql.NVarChar(255), effectiveDefectiveNote)
            .input(
              'MarkedDefectiveBy',
              sql.Int,
              effectiveIsDefective ? current.MarkedDefectiveBy || user.UserID : null
            )
            .query(`
              UPDATE dbo.ExchangeDetails
              SET ReplacementVariantID = @ReplacementVariantID,
                  OriginalPaidAmount = @OriginalPaidAmount,
                  ReplacementAmount = @ReplacementAmount,
                  PriceDifference = @PriceDifference,
                  DifferencePaymentMethod = @DifferencePaymentMethod,
                  IsDefective = @IsDefective,
                  DefectiveNote = @DefectiveNote,
                  MarkedDefectiveBy = @MarkedDefectiveBy,
                  UpdatedAt = GETDATE()
              WHERE ReturnID = @ReturnID
            `);
        } else {
          await new sql.Request(tx)
            .input('ReturnID', sql.Int, returnId)
            .input('ReplacementVariantID', sql.Int, replacementVariantId)
            .input('Quantity', sql.Int, current.Quantity)
            .input('OriginalPaidAmount', sql.Decimal(10, 2), originalPaidAmount)
            .input('ReplacementAmount', sql.Decimal(10, 2), replacementAmount)
            .input('PriceDifference', sql.Decimal(10, 2), priceDifference)
            .input('DifferencePaymentMethod', sql.NVarChar(20), effectivePayMethod)
            .input('IsDefective', sql.Bit, effectiveIsDefective ? 1 : 0)
            .input('DefectiveNote', sql.NVarChar(255), effectiveDefectiveNote)
            .input('MarkedDefectiveBy', sql.Int, effectiveIsDefective ? user.UserID : null)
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
        }
      }

      // Atomic one-time status guard: WHERE Status = 'Pending'
      const updRes = await new sql.Request(tx)
        .input('ReturnID', sql.Int, returnId)
        .input('Status', sql.NVarChar(20), action)
        .input('ApprovedBy', sql.Int, user.UserID)
        .query(`
          UPDATE dbo.ReturnsExchanges
          SET Status = @Status, ApprovedBy = @ApprovedBy
          OUTPUT INSERTED.*
          WHERE ReturnID = @ReturnID AND Status = 'Pending'
        `);

      if (!updRes.recordset[0]) {
        throw createHttpError('Request was already processed concurrently.', 409);
      }

      const metaExists = await new sql.Request(tx)
        .input('ReturnID', sql.Int, returnId)
        .query('SELECT ReturnID FROM dbo.ReturnMeta WHERE ReturnID = @ReturnID');

      if (metaExists.recordset.length > 0) {
        await new sql.Request(tx)
          .input('ReturnID', sql.Int, returnId)
          .input('ReplacementVariantID', sql.Int, replacementVariantId)
          .input('ResolutionNote', sql.NVarChar(255), resolutionNote || null)
          .query(`
            UPDATE dbo.ReturnMeta
            SET ReplacementVariantID = COALESCE(@ReplacementVariantID, ReplacementVariantID),
                ResolutionNote = @ResolutionNote,
                ProcessedAt = GETDATE()
            WHERE ReturnID = @ReturnID
          `);
      } else {
        await new sql.Request(tx)
          .input('ReturnID', sql.Int, returnId)
          .input('ReplacementVariantID', sql.Int, replacementVariantId)
          .input('ResolutionNote', sql.NVarChar(255), resolutionNote || null)
          .query(`
            INSERT INTO dbo.ReturnMeta (ReturnID, ReplacementVariantID, ResolutionNote, ProcessedAt)
            VALUES (@ReturnID, @ReplacementVariantID, @ResolutionNote, GETDATE())
          `);
      }

      return updRes.recordset[0];
    });

    return NextResponse.json({ returnRequest: updated });
  } catch (err) {
    console.error('Exchange PATCH error:', err.message);
    const mapped = mapSqlError(err, 'Failed to process exchange request.');
    return jsonError(mapped.message, mapped.status);
  }
}
