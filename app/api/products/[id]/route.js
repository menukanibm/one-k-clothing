import { NextResponse } from 'next/server';
import { getCurrentUser, requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { canSeeCostPrice, isStaffRole, PERMISSIONS } from '@/lib/permissions';
import {
  buildProductMediaResponse,
  validateAndNormalizeMedia,
} from '@/lib/productMedia';
import {
  createHttpError,
  jsonError,
  mapSqlError,
  parseNonNegativeNumber,
  parsePositiveInt,
} from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request, { params }) {
  const { id } = await params;
  const productId = parsePositiveInt(id);
  if (!productId) return jsonError('Invalid product ID.', 400);

  try {
    const user = await getCurrentUser(request);
    const roleName = user?.RoleName || null;
    const isStaff = isStaffRole(roleName);
    const showCost = canSeeCostPrice(roleName);

    const pool = await getPool();
    const costCol = showCost ? 'p.CostPrice,' : '';
    const supplierCol = showCost ? 'p.SupplierID, s.SupplierName, s.Country AS SupplierCountry,' : '';
    const supplierJoin = showCost
      ? 'LEFT JOIN dbo.Suppliers s ON p.SupplierID = s.SupplierID'
      : '';

    const pRes = await pool
      .request()
      .input('ProductID', sql.Int, productId)
      .query(`
        SELECT
          p.ProductID,
          p.ProductName,
          p.CategoryID,
          c.CategoryName,
          ${supplierCol}
          p.Description,
          ${costCol}
          p.SellingPrice,
          p.ImageUrl,
          p.IsActive,
          p.CreatedAt
        FROM dbo.Products p
        INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
        ${supplierJoin}
        WHERE p.ProductID = @ProductID
      `);

    const product = pRes.recordset[0];
    if (!product || (!product.IsActive && !isStaff)) {
      return jsonError('Product not found.', 404);
    }

    const vRes = await pool
      .request()
      .input('ProductID', sql.Int, productId)
      .query(`
        SELECT VariantID, ProductID, Size, Color, SKU, StockQty, LowStockThreshold
        FROM dbo.ProductVariants
        WHERE ProductID = @ProductID
        ORDER BY VariantID
      `);

    const mRes = await pool
      .request()
      .input('ProductId', sql.Int, productId)
      .query(`
        SELECT MediaId, ProductId, MediaType, MediaUrl, ColorName, SortOrder, CreatedAt
        FROM dbo.ProductMedia
        WHERE ProductId = @ProductId
        ORDER BY SortOrder ASC, MediaId ASC
      `);

    const media = buildProductMediaResponse(mRes.recordset, product.ImageUrl);

    return NextResponse.json({
      product: { ...product, variants: vRes.recordset, media },
    });
  } catch (err) {
    console.error('Product GET error:', err.message);
    return jsonError('Failed to load product.', 500);
  }
}

export async function PUT(request, { params }) {
  const { user, error } = await requireAuth(request, PERMISSIONS.MANAGE_PRODUCTS);
  if (error) return error;

  const { id } = await params;
  const productId = parsePositiveInt(id);
  if (!productId) return jsonError('Invalid product ID.', 400);

  try {
    const body = await request.json().catch(() => ({}));
    const productName = String(body.productName || '').trim();
    const categoryId = parsePositiveInt(body.categoryId);
    const supplierId = body.supplierId ? parsePositiveInt(body.supplierId) : null;
    const description = String(body.description || '').trim();
    const costPrice = parseNonNegativeNumber(body.costPrice);
    const sellingPrice = parseNonNegativeNumber(body.sellingPrice);
    const hasMedia = Object.prototype.hasOwnProperty.call(body, 'media') && body.media !== undefined;
    const imageUrl = String(body.imageUrl || '').trim();
    const isActive = body.isActive === undefined ? true : Boolean(body.isActive);
    const variants = Array.isArray(body.variants) ? body.variants : null;

    if (!productName || productName.length > 150) {
      return jsonError('Product name is required (max 150 characters).', 400);
    }
    if (!categoryId) return jsonError('Please select a valid category.', 400);
    if (costPrice === null || sellingPrice === null) {
      return jsonError('Valid cost price and selling price are required.', 400);
    }

    const updated = await withTransaction(async (tx) => {
      const existingRes = await new sql.Request(tx)
        .input('ProductID', sql.Int, productId)
        .query('SELECT ProductID, ImageUrl FROM dbo.Products WITH (UPDLOCK, ROWLOCK) WHERE ProductID = @ProductID');
      const existingProduct = existingRes.recordset[0];
      if (!existingProduct) {
        throw createHttpError('Product not found.', 404);
      }

      // If `media` is omitted from PUT, leave existing media and ImageUrl untouched (unless explicit imageUrl provided)
      let coverImageUrl = existingProduct.ImageUrl || null;
      let normalizedMedia = null;

      if (hasMedia) {
        normalizedMedia = validateAndNormalizeMedia(body.media, {
          existingImageUrl: existingProduct.ImageUrl,
        });
        coverImageUrl = normalizedMedia.coverImageUrl;
      } else if (Object.prototype.hasOwnProperty.call(body, 'imageUrl') && body.imageUrl !== undefined) {
        if (imageUrl && imageUrl.length > 255) {
          throw createHttpError('Image URL must be 255 characters or fewer.', 400);
        }
        if (
          imageUrl &&
          imageUrl !== existingProduct.ImageUrl &&
          !/^https:\/\/res\.cloudinary\.com\/ou0npwh8\//i.test(imageUrl)
        ) {
          throw createHttpError(
            'Image URL must start with https://res.cloudinary.com/ou0npwh8/.',
            400
          );
        }
        coverImageUrl = imageUrl || null;
      }

      const pRes = await new sql.Request(tx)
        .input('ProductID', sql.Int, productId)
        .input('ProductName', sql.NVarChar(150), productName)
        .input('CategoryID', sql.Int, categoryId)
        .input('SupplierID', sql.Int, supplierId)
        .input('Description', sql.NVarChar(sql.MAX), description || null)
        .input('CostPrice', sql.Decimal(10, 2), costPrice)
        .input('SellingPrice', sql.Decimal(10, 2), sellingPrice)
        .input('ImageUrl', sql.NVarChar(255), coverImageUrl || null)
        .input('IsActive', sql.Bit, isActive ? 1 : 0)
        .query(`
          UPDATE dbo.Products
          SET ProductName = @ProductName,
              CategoryID = @CategoryID,
              SupplierID = @SupplierID,
              Description = @Description,
              CostPrice = @CostPrice,
              SellingPrice = @SellingPrice,
              ImageUrl = @ImageUrl,
              IsActive = @IsActive
          OUTPUT INSERTED.*
          WHERE ProductID = @ProductID
        `);

      const product = pRes.recordset[0];
      if (!product) {
        throw createHttpError('Product not found.', 404);
      }

      // Sync ProductMedia only when `media` key was explicitly provided in PUT body
      if (hasMedia) {
        await new sql.Request(tx)
          .input('ProductId', sql.Int, productId)
          .query('DELETE FROM dbo.ProductMedia WHERE ProductId = @ProductId');

        for (const m of normalizedMedia.items) {
          await new sql.Request(tx)
            .input('ProductId', sql.Int, productId)
            .input('MediaType', sql.VarChar(10), m.mediaType)
            .input('MediaUrl', sql.NVarChar(500), m.mediaUrl)
            .input('ColorName', sql.NVarChar(100), m.colorName)
            .input('SortOrder', sql.Int, m.sortOrder)
            .query(`
              INSERT INTO dbo.ProductMedia (ProductId, MediaType, MediaUrl, ColorName, SortOrder)
              VALUES (@ProductId, @MediaType, @MediaUrl, @ColorName, @SortOrder)
            `);
        }
      }

      if (variants) {
        const seenSkus = new Set();
        for (const v of variants) {
          const sku = String(v.sku || '').trim().toUpperCase();
          if (!sku) throw createHttpError('Every variant must have a SKU.', 400);
          if (seenSkus.has(sku)) throw createHttpError(`Duplicate SKU "${sku}".`, 400);
          seenSkus.add(sku);
        }

        for (const v of variants) {
          const variantId = v.variantId ? parsePositiveInt(v.variantId) : null;
          const size = String(v.size || '').trim();
          const color = String(v.color || '').trim();
          const sku = String(v.sku || '').trim().toUpperCase();
          const lowStockThreshold = Math.max(0, Math.floor(Number(v.lowStockThreshold ?? 5)));

          if (variantId) {
            const dup = await new sql.Request(tx)
              .input('SKU', sql.NVarChar(50), sku)
              .input('VariantID', sql.Int, variantId)
              .query(
                'SELECT VariantID FROM dbo.ProductVariants WHERE UPPER(SKU) = @SKU AND VariantID <> @VariantID'
              );
            if (dup.recordset.length > 0) {
              throw createHttpError(`SKU "${sku}" is already used by another variant.`, 409);
            }

            await new sql.Request(tx)
              .input('VariantID', sql.Int, variantId)
              .input('ProductID', sql.Int, productId)
              .input('Size', sql.NVarChar(20), size || null)
              .input('Color', sql.NVarChar(30), color || null)
              .input('SKU', sql.NVarChar(50), sku)
              .input('LowStockThreshold', sql.Int, lowStockThreshold)
              .query(`
                UPDATE dbo.ProductVariants
                SET Size = @Size, Color = @Color, SKU = @SKU, LowStockThreshold = @LowStockThreshold
                WHERE VariantID = @VariantID AND ProductID = @ProductID
              `);
          } else {
            const dup = await new sql.Request(tx)
              .input('SKU', sql.NVarChar(50), sku)
              .query('SELECT VariantID FROM dbo.ProductVariants WHERE UPPER(SKU) = @SKU');
            if (dup.recordset.length > 0) {
              throw createHttpError(`SKU "${sku}" is already used by another variant.`, 409);
            }
            const stockQty = Math.max(0, Math.floor(Number(v.stockQty || 0)));
            const vIns = await new sql.Request(tx)
              .input('ProductID', sql.Int, productId)
              .input('Size', sql.NVarChar(20), size || null)
              .input('Color', sql.NVarChar(30), color || null)
              .input('SKU', sql.NVarChar(50), sku)
              .input('StockQty', sql.Int, stockQty)
              .input('LowStockThreshold', sql.Int, lowStockThreshold)
              .query(`
                INSERT INTO dbo.ProductVariants (ProductID, Size, Color, SKU, StockQty, LowStockThreshold)
                OUTPUT INSERTED.VariantID
                VALUES (@ProductID, @Size, @Color, @SKU, @StockQty, @LowStockThreshold)
              `);

            if (stockQty > 0) {
              await new sql.Request(tx)
                .input('VariantID', sql.Int, vIns.recordset[0].VariantID)
                .input('ChangeType', sql.NVarChar(30), 'Stock-In')
                .input('QuantityChanged', sql.Int, stockQty)
                .input('Reason', sql.NVarChar(255), 'Initial stock for new variant')
                .input('UpdatedBy', sql.Int, user.UserID)
                .query(`
                  INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
                  VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
                `);
            }
          }
        }
      }

      const vRes = await new sql.Request(tx)
        .input('ProductID', sql.Int, productId)
        .query('SELECT * FROM dbo.ProductVariants WHERE ProductID = @ProductID ORDER BY VariantID');

      const mRes = await new sql.Request(tx)
        .input('ProductId', sql.Int, productId)
        .query(`
          SELECT MediaId, ProductId, MediaType, MediaUrl, ColorName, SortOrder, CreatedAt
          FROM dbo.ProductMedia
          WHERE ProductId = @ProductId
          ORDER BY SortOrder ASC, MediaId ASC
        `);

      return {
        ...product,
        variants: vRes.recordset,
        media: buildProductMediaResponse(mRes.recordset, product.ImageUrl),
      };
    });

    return NextResponse.json({ product: updated });
  } catch (err) {
    console.error('Product PUT error:', err.message);
    const mapped = mapSqlError(err, 'Failed to update product.');
    return jsonError(mapped.message, mapped.status);
  }
}

/**
 * Soft-deactivate product (IsActive = 0) instead of deleting records with history.
 */
export async function DELETE(request, { params }) {
  const { error } = await requireAuth(request, PERMISSIONS.MANAGE_PRODUCTS);
  if (error) return error;

  const { id } = await params;
  const productId = parsePositiveInt(id);
  if (!productId) return jsonError('Invalid product ID.', 400);

  try {
    const pool = await getPool();
    const res = await pool
      .request()
      .input('ProductID', sql.Int, productId)
      .query(`
        UPDATE dbo.Products
        SET IsActive = 0
        OUTPUT INSERTED.ProductID, INSERTED.IsActive
        WHERE ProductID = @ProductID
      `);

    if (!res.recordset[0]) return jsonError('Product not found.', 404);
    return NextResponse.json({ ok: true, productId, isActive: false });
  } catch (err) {
    console.error('Product DELETE error:', err.message);
    return jsonError('Failed to deactivate product.', 500);
  }
}
