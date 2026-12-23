import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { sql, withTransaction } from '@/lib/db';
import { PERMISSIONS } from '@/lib/permissions';
import { createHttpError, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

export async function POST(request, { params }) {
  const { user, error } = await requireAuth(request, PERMISSIONS.MANAGE_PRODUCTS);
  if (error) return error;

  const { id } = await params;
  const productId = parsePositiveInt(id);
  if (!productId) return jsonError('Invalid product ID.', 400);

  try {
    const body = await request.json().catch(() => ({}));
    const size = String(body.size || '').trim();
    const color = String(body.color || '').trim();
    const sku = String(body.sku || '').trim().toUpperCase();
    const stockQty = Math.max(0, Math.floor(Number(body.stockQty || 0)));
    const lowStockThreshold = Math.max(0, Math.floor(Number(body.lowStockThreshold ?? 5)));

    if (!sku || sku.length > 50) {
      return jsonError('A valid unique SKU is required (max 50 characters).', 400);
    }

    const variant = await withTransaction(async (tx) => {
      const pExists = await new sql.Request(tx)
        .input('ProductID', sql.Int, productId)
        .query('SELECT ProductID FROM dbo.Products WHERE ProductID = @ProductID');
      if (pExists.recordset.length === 0) {
        throw createHttpError('Product not found.', 404);
      }

      const dup = await new sql.Request(tx)
        .input('SKU', sql.NVarChar(50), sku)
        .query('SELECT VariantID FROM dbo.ProductVariants WHERE UPPER(SKU) = @SKU');
      if (dup.recordset.length > 0) {
        throw createHttpError(`SKU "${sku}" is already in use.`, 409);
      }

      const vRes = await new sql.Request(tx)
        .input('ProductID', sql.Int, productId)
        .input('Size', sql.NVarChar(20), size || null)
        .input('Color', sql.NVarChar(30), color || null)
        .input('SKU', sql.NVarChar(50), sku)
        .input('StockQty', sql.Int, stockQty)
        .input('LowStockThreshold', sql.Int, lowStockThreshold)
        .query(`
          INSERT INTO dbo.ProductVariants (ProductID, Size, Color, SKU, StockQty, LowStockThreshold)
          OUTPUT INSERTED.*
          VALUES (@ProductID, @Size, @Color, @SKU, @StockQty, @LowStockThreshold)
        `);
      const row = vRes.recordset[0];

      if (stockQty > 0) {
        await new sql.Request(tx)
          .input('VariantID', sql.Int, row.VariantID)
          .input('ChangeType', sql.NVarChar(30), 'Stock-In')
          .input('QuantityChanged', sql.Int, stockQty)
          .input('Reason', sql.NVarChar(255), 'Initial stock for new variant')
          .input('UpdatedBy', sql.Int, user.UserID)
          .query(`
            INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
            VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
          `);
      }

      return row;
    });

    return NextResponse.json({ variant }, { status: 201 });
  } catch (err) {
    console.error('Variant POST error:', err.message);
    const mapped = mapSqlError(err, 'Failed to add variant.');
    return jsonError(mapped.message, mapped.status);
  }
}
