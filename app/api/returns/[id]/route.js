import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { sql, withTransaction } from '@/lib/db';
import { PERMISSIONS } from '@/lib/permissions';
import { createHttpError, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

export async function PATCH(request, { params }) {
  const { user, error } = await requireAuth(request, PERMISSIONS.APPROVE_RETURN);
  if (error) return error;

  const { id } = await params;
  const returnId = parsePositiveInt(id);
  if (!returnId) return jsonError('Invalid return ID.', 400);

  try {
    const body = await request.json().catch(() => ({}));
    const action = body.action === 'Approve' ? 'Approved' : body.action === 'Reject' ? 'Rejected' : null;
    const resolutionNote = String(body.resolutionNote || '').trim().slice(0, 255);
    const bodyReplacementId = body.replacementVariantId ? parsePositiveInt(body.replacementVariantId) : null;

    if (!action) {
      return jsonError('Action must be "Approve" or "Reject".', 400);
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
            rm.ReplacementVariantID
          FROM dbo.ReturnsExchanges r WITH (UPDLOCK, ROWLOCK)
          LEFT JOIN dbo.ReturnMeta rm WITH (UPDLOCK, ROWLOCK) ON r.ReturnID = rm.ReturnID
          WHERE r.ReturnID = @ReturnID
        `);

      const current = rRes.recordset[0];
      if (!current) throw createHttpError('Return request not found.', 404);

      if (current.Status !== 'Pending') {
        throw createHttpError(
          `This request has already been ${current.Status.toLowerCase()} and cannot be processed again.`,
          409
        );
      }

      const replacementVariantId = bodyReplacementId || current.ReplacementVariantID || null;

      if (action === 'Approved') {
        // 1. Restore returned variant stock
        await new sql.Request(tx)
          .input('VariantID', sql.Int, current.VariantID)
          .input('Qty', sql.Int, current.Quantity)
          .query(`
            UPDATE dbo.ProductVariants
            SET StockQty = StockQty + @Qty
            WHERE VariantID = @VariantID
          `);

        await new sql.Request(tx)
          .input('VariantID', sql.Int, current.VariantID)
          .input('ChangeType', sql.NVarChar(30), 'Return')
          .input('QuantityChanged', sql.Int, current.Quantity)
          .input(
            'Reason',
            sql.NVarChar(255),
            `${current.ReturnType} #RET-${current.ReturnID} (Order #OK-${String(current.OrderID).padStart(5, '0')}) approved`
          )
          .input('UpdatedBy', sql.Int, user.UserID)
          .query(`
            INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
            VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
          `);

        // 2. If Exchange, conditionally deduct replacement variant in the same transaction
        if (current.ReturnType === 'Exchange') {
          if (!replacementVariantId) {
            throw createHttpError(
              'A replacement variant is required to approve an exchange.',
              400
            );
          }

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
              'Insufficient stock for the replacement variant. Exchange could not be approved.',
              409
            );
          }

          await new sql.Request(tx)
            .input('VariantID', sql.Int, replacementVariantId)
            .input('ChangeType', sql.NVarChar(30), 'Sale')
            .input('QuantityChanged', sql.Int, -current.Quantity)
            .input(
              'Reason',
              sql.NVarChar(255),
              `Exchange #RET-${current.ReturnID} replacement issued (Order #OK-${String(current.OrderID).padStart(5, '0')})`
            )
            .input('UpdatedBy', sql.Int, user.UserID)
            .query(`
              INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
              VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
            `);
        }
      }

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
    console.error('Return PATCH error:', err.message);
    const mapped = mapSqlError(err, 'Failed to process return request.');
    return jsonError(mapped.message, mapped.status);
  }
}
