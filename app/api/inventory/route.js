import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { canSeeCostPrice, PERMISSIONS } from '@/lib/permissions';
import { createHttpError, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  const { user, error } = await requireAuth(request, PERMISSIONS.VIEW_INVENTORY);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();
    const filter = searchParams.get('filter') || 'all'; // all | low | out
    const logSearch = (searchParams.get('logSearch') || '').trim();
    const logType = searchParams.get('logType') || '';
    const showCost = canSeeCostPrice(user.RoleName);

    const pool = await getPool();
    const vReq = pool.request();
    const where = ['p.IsActive = 1'];

    if (search) {
      vReq.input('Search', sql.NVarChar(160), `%${search}%`);
      where.push('(p.ProductName LIKE @Search OR pv.SKU LIKE @Search OR pv.Color LIKE @Search OR pv.Size LIKE @Search OR c.CategoryName LIKE @Search)');
    }
    if (filter === 'low') {
      where.push('pv.StockQty > 0 AND pv.StockQty <= pv.LowStockThreshold');
    } else if (filter === 'out') {
      where.push('pv.StockQty = 0');
    } else if (filter === 'alert') {
      where.push('pv.StockQty <= pv.LowStockThreshold');
    }

    const costCol = showCost ? 'p.CostPrice,' : '';

    const variantsRes = await vReq.query(`
      SELECT
        pv.VariantID,
        pv.ProductID,
        p.ProductName,
        c.CategoryName,
        pv.Size,
        pv.Color,
        pv.SKU,
        pv.StockQty,
        pv.LowStockThreshold,
        p.SellingPrice,
        ${costCol}
        p.ImageUrl
      FROM dbo.ProductVariants pv
      INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
      INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
      WHERE ${where.join(' AND ')}
      ORDER BY
        CASE WHEN pv.StockQty = 0 THEN 0 WHEN pv.StockQty <= pv.LowStockThreshold THEN 1 ELSE 2 END,
        p.ProductName,
        pv.SKU
    `);

    const summaryRes = await pool.request().query(`
      SELECT
        COUNT(*) AS TotalVariants,
        ISNULL(SUM(pv.StockQty), 0) AS TotalUnits,
        SUM(CASE WHEN pv.StockQty = 0 THEN 1 ELSE 0 END) AS OutOfStockCount,
        SUM(CASE WHEN pv.StockQty > 0 AND pv.StockQty <= pv.LowStockThreshold THEN 1 ELSE 0 END) AS LowStockCount
      FROM dbo.ProductVariants pv
      INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
      WHERE p.IsActive = 1
    `);

    const logReq = pool.request();
    const logWhere = [];
    if (logSearch) {
      logReq.input('LogSearch', sql.NVarChar(160), `%${logSearch}%`);
      logWhere.push('(p.ProductName LIKE @LogSearch OR pv.SKU LIKE @LogSearch OR l.Reason LIKE @LogSearch OR u.FullName LIKE @LogSearch)');
    }
    if (['Stock-In', 'Sale', 'Return', 'Damaged', 'Adjustment'].includes(logType)) {
      logReq.input('LogType', sql.NVarChar(30), logType);
      logWhere.push('l.ChangeType = @LogType');
    }

    const logWhereSql = logWhere.length ? `WHERE ${logWhere.join(' AND ')}` : '';
    const logsRes = await logReq.query(`
      SELECT TOP 100
        l.LogID,
        l.VariantID,
        pv.SKU,
        pv.Size,
        pv.Color,
        p.ProductName,
        l.ChangeType,
        l.QuantityChanged,
        l.Reason,
        l.UpdatedBy,
        u.FullName AS UpdatedByName,
        l.LogDate
      FROM dbo.InventoryLogs l
      INNER JOIN dbo.ProductVariants pv ON l.VariantID = pv.VariantID
      INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
      LEFT JOIN dbo.Users u ON l.UpdatedBy = u.UserID
      ${logWhereSql}
      ORDER BY l.LogDate DESC, l.LogID DESC
    `);

    return NextResponse.json({
      summary: summaryRes.recordset[0],
      variants: variantsRes.recordset,
      logs: logsRes.recordset,
    });
  } catch (err) {
    console.error('Inventory GET error:', err.message);
    return jsonError('Failed to load inventory.', 500);
  }
}

export async function POST(request) {
  const { user, error } = await requireAuth(request, PERMISSIONS.MANAGE_INVENTORY);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const variantId = parsePositiveInt(body.variantId);
    const changeType = String(body.changeType || '').trim();
    const rawQty = Number(body.quantity);
    const reason = String(body.reason || '').trim().slice(0, 255);
    const lowStockThreshold =
      body.lowStockThreshold !== undefined && body.lowStockThreshold !== ''
        ? Number(body.lowStockThreshold)
        : null;

    if (!variantId) return jsonError('Please select a valid variant.', 400);
    if (!['Stock-In', 'Damaged', 'Adjustment'].includes(changeType)) {
      return jsonError('Change type must be Stock-In, Damaged, or Adjustment.', 400);
    }
    if (!Number.isInteger(rawQty) || rawQty === 0) {
      return jsonError('Quantity must be a non-zero whole number.', 400);
    }
    if (!reason) {
      return jsonError('Please provide a reason for this inventory adjustment.', 400);
    }

    let delta = rawQty;
    if (changeType === 'Stock-In') {
      delta = Math.abs(rawQty);
    } else if (changeType === 'Damaged') {
      delta = -Math.abs(rawQty);
    }

    const result = await withTransaction(async (tx) => {
      if (delta < 0) {
        const deduct = await new sql.Request(tx)
          .input('VariantID', sql.Int, variantId)
          .input('AbsQty', sql.Int, Math.abs(delta))
          .query(`
            UPDATE dbo.ProductVariants
            SET StockQty = StockQty - @AbsQty
            OUTPUT INSERTED.*
            WHERE VariantID = @VariantID AND StockQty >= @AbsQty
          `);
        if (!deduct.recordset[0]) {
          throw createHttpError(
            'Adjustment failed: stock cannot go below zero.',
            409
          );
        }
      } else {
        const add = await new sql.Request(tx)
          .input('VariantID', sql.Int, variantId)
          .input('Qty', sql.Int, delta)
          .query(`
            UPDATE dbo.ProductVariants
            SET StockQty = StockQty + @Qty
            OUTPUT INSERTED.*
            WHERE VariantID = @VariantID
          `);
        if (!add.recordset[0]) {
          throw createHttpError('Variant not found.', 404);
        }
      }

      if (lowStockThreshold !== null && Number.isInteger(lowStockThreshold) && lowStockThreshold >= 0) {
        await new sql.Request(tx)
          .input('VariantID', sql.Int, variantId)
          .input('Threshold', sql.Int, lowStockThreshold)
          .query(`
            UPDATE dbo.ProductVariants
            SET LowStockThreshold = @Threshold
            WHERE VariantID = @VariantID
          `);
      }

      const logRes = await new sql.Request(tx)
        .input('VariantID', sql.Int, variantId)
        .input('ChangeType', sql.NVarChar(30), changeType)
        .input('QuantityChanged', sql.Int, delta)
        .input('Reason', sql.NVarChar(255), reason)
        .input('UpdatedBy', sql.Int, user.UserID)
        .query(`
          INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
          OUTPUT INSERTED.*
          VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
        `);

      const updatedVar = await new sql.Request(tx)
        .input('VariantID', sql.Int, variantId)
        .query('SELECT * FROM dbo.ProductVariants WHERE VariantID = @VariantID');

      return { variant: updatedVar.recordset[0], log: logRes.recordset[0] };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error('Inventory POST error:', err.message);
    const mapped = mapSqlError(err, 'Failed to adjust inventory.');
    return jsonError(mapped.message, mapped.status);
  }
}
