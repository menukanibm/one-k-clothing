import { NextResponse } from 'next/server';
import { getCurrentUser, requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { canSeeCostPrice, isStaffRole, PERMISSIONS } from '@/lib/permissions';
import { validateAndNormalizeMedia } from '@/lib/productMedia';
import {
  createHttpError,
  jsonError,
  mapSqlError,
  parseNonNegativeNumber,
  parsePositiveInt,
} from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  try {
    const user = await getCurrentUser(request);
    const roleName = user?.RoleName || null;
    const isStaff = isStaffRole(roleName);
    const showCost = canSeeCostPrice(roleName);

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();
    const categoryId = parsePositiveInt(searchParams.get('category'));
    const size = (searchParams.get('size') || '').trim();
    const color = (searchParams.get('color') || '').trim();
    const minPrice = parseNonNegativeNumber(searchParams.get('minPrice'));
    const maxPrice = parseNonNegativeNumber(searchParams.get('maxPrice'));
    const sort = searchParams.get('sort') || 'newest';
    const includeInactive = isStaff && searchParams.get('includeInactive') === 'true';
    const page = Math.max(1, parsePositiveInt(searchParams.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, parsePositiveInt(searchParams.get('limit')) || 12));
    const offset = (page - 1) * limit;

    const pool = await getPool();
    const whereParts = [];
    const req = pool.request();

    if (!includeInactive) {
      whereParts.push('p.IsActive = 1');
    }
    if (search) {
      req.input('Search', sql.NVarChar(160), `%${search}%`);
      whereParts.push(`(
        p.ProductName LIKE @Search
        OR p.Description LIKE @Search
        OR c.CategoryName LIKE @Search
        OR EXISTS (
          SELECT 1 FROM dbo.ProductVariants pv
          WHERE pv.ProductID = p.ProductID AND pv.SKU LIKE @Search
        )
      )`);
    }
    if (categoryId) {
      req.input('CategoryID', sql.Int, categoryId);
      whereParts.push('p.CategoryID = @CategoryID');
    }
    if (minPrice !== null) {
      req.input('MinPrice', sql.Decimal(10, 2), minPrice);
      whereParts.push('p.SellingPrice >= @MinPrice');
    }
    if (maxPrice !== null) {
      req.input('MaxPrice', sql.Decimal(10, 2), maxPrice);
      whereParts.push('p.SellingPrice <= @MaxPrice');
    }
    if (size) {
      req.input('Size', sql.NVarChar(20), size);
      whereParts.push(`EXISTS (
        SELECT 1 FROM dbo.ProductVariants pv
        WHERE pv.ProductID = p.ProductID AND pv.Size = @Size
      )`);
    }
    if (color) {
      req.input('Color', sql.NVarChar(30), color);
      whereParts.push(`EXISTS (
        SELECT 1 FROM dbo.ProductVariants pv
        WHERE pv.ProductID = p.ProductID AND pv.Color = @Color
      )`);
    }

    const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';

    let orderBySql = 'ORDER BY p.CreatedAt DESC, p.ProductID DESC';
    switch (sort) {
      case 'price_asc':
        orderBySql = 'ORDER BY p.SellingPrice ASC, p.ProductID DESC';
        break;
      case 'price_desc':
        orderBySql = 'ORDER BY p.SellingPrice DESC, p.ProductID DESC';
        break;
      case 'name':
        orderBySql = 'ORDER BY p.ProductName ASC';
        break;
      case 'popular':
        orderBySql = 'ORDER BY ISNULL(sales.UnitsSold, 0) DESC, p.CreatedAt DESC';
        break;
      default:
        orderBySql = 'ORDER BY p.CreatedAt DESC, p.ProductID DESC';
    }

    const countRes = await req.query(`
      SELECT COUNT(*) AS Total
      FROM dbo.Products p
      INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
      ${whereSql}
    `);
    const total = Number(countRes.recordset[0]?.Total || 0);

    const listReq = pool.request();
    if (search) listReq.input('Search', sql.NVarChar(160), `%${search}%`);
    if (categoryId) listReq.input('CategoryID', sql.Int, categoryId);
    if (minPrice !== null) listReq.input('MinPrice', sql.Decimal(10, 2), minPrice);
    if (maxPrice !== null) listReq.input('MaxPrice', sql.Decimal(10, 2), maxPrice);
    if (size) listReq.input('Size', sql.NVarChar(20), size);
    if (color) listReq.input('Color', sql.NVarChar(30), color);
    listReq.input('Offset', sql.Int, offset);
    listReq.input('Limit', sql.Int, limit);

    const costCol = showCost ? 'p.CostPrice,' : '';
    const supplierCol = showCost ? 'p.SupplierID, s.SupplierName,' : '';
    const supplierJoin = showCost
      ? 'LEFT JOIN dbo.Suppliers s ON p.SupplierID = s.SupplierID'
      : '';

    const dataRes = await listReq.query(`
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
        p.CreatedAt,
        ISNULL(sales.UnitsSold, 0) AS UnitsSold,
        ISNULL(stk.TotalStock, 0) AS TotalStock,
        ISNULL(stk.VariantCount, 0) AS VariantCount,
        ISNULL(stk.LowStockCount, 0) AS LowStockCount
      FROM dbo.Products p
      INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
      ${supplierJoin}
      LEFT JOIN (
        SELECT pv.ProductID, SUM(pv.StockQty) AS TotalStock, COUNT(*) AS VariantCount,
          SUM(CASE WHEN pv.StockQty <= pv.LowStockThreshold THEN 1 ELSE 0 END) AS LowStockCount
        FROM dbo.ProductVariants pv
        GROUP BY pv.ProductID
      ) stk ON p.ProductID = stk.ProductID
      LEFT JOIN (
        SELECT pv.ProductID, SUM(oi.Quantity) AS UnitsSold
        FROM dbo.OrderItems oi
        INNER JOIN dbo.Orders o ON oi.OrderID = o.OrderID AND o.OrderStatus <> 'Cancelled'
        INNER JOIN dbo.ProductVariants pv ON oi.VariantID = pv.VariantID
        GROUP BY pv.ProductID
      ) sales ON p.ProductID = sales.ProductID
      ${whereSql}
      ${orderBySql}
      OFFSET @Offset ROWS FETCH NEXT @Limit ROWS ONLY
    `);

    const products = dataRes.recordset;

    // Fetch variants for returned products
    if (products.length > 0) {
      const ids = products.map((p) => Number(p.ProductID));
      const vReq = pool.request();
      const paramNames = ids.map((id, i) => {
        vReq.input(`id${i}`, sql.Int, id);
        return `@id${i}`;
      });
      const vRes = await vReq.query(`
        SELECT VariantID, ProductID, Size, Color, SKU, StockQty, LowStockThreshold
        FROM dbo.ProductVariants
        WHERE ProductID IN (${paramNames.join(',')})
        ORDER BY VariantID
      `);
      const byProduct = new Map();
      for (const v of vRes.recordset) {
        if (!byProduct.has(v.ProductID)) byProduct.set(v.ProductID, []);
        byProduct.get(v.ProductID).push(v);
      }
      for (const p of products) {
        p.variants = byProduct.get(p.ProductID) || [];
      }
    }

    // Filter facets (distinct sizes & colors across active products)
    let facets = null;
    if (searchParams.get('facets') === 'true') {
      const facetRes = await pool.request().query(`
        SELECT DISTINCT Size FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
        WHERE p.IsActive = 1 AND pv.Size IS NOT NULL AND pv.Size <> ''
        ORDER BY Size;
        SELECT DISTINCT Color FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
        WHERE p.IsActive = 1 AND pv.Color IS NOT NULL AND pv.Color <> ''
        ORDER BY Color;
      `);
      facets = {
        sizes: facetRes.recordsets[0].map((r) => r.Size),
        colors: facetRes.recordsets[1].map((r) => r.Color),
      };
    }

    return NextResponse.json({
      products,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      ...(facets ? { facets } : {}),
    });
  } catch (err) {
    console.error('Products GET error:', err.message);
    return jsonError('Failed to load products.', 500);
  }
}

export async function POST(request) {
  const { user, error } = await requireAuth(request, PERMISSIONS.MANAGE_PRODUCTS);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const productName = String(body.productName || '').trim();
    const categoryId = parsePositiveInt(body.categoryId);
    const supplierId = body.supplierId ? parsePositiveInt(body.supplierId) : null;
    const description = String(body.description || '').trim();
    const costPrice = parseNonNegativeNumber(body.costPrice);
    const sellingPrice = parseNonNegativeNumber(body.sellingPrice);
    const imageUrl = String(body.imageUrl || '').trim();
    const hasMedia = Object.prototype.hasOwnProperty.call(body, 'media') && body.media !== undefined;
    const variants = Array.isArray(body.variants) ? body.variants : [];

    if (!productName || productName.length > 150) {
      return jsonError('Product name is required (max 150 characters).', 400);
    }
    if (!categoryId) {
      return jsonError('Please select a valid category.', 400);
    }
    if (costPrice === null || sellingPrice === null) {
      return jsonError('Valid cost price and selling price are required.', 400);
    }

    let normalizedMedia = null;
    let coverImageUrl = imageUrl || null;
    if (hasMedia) {
      normalizedMedia = validateAndNormalizeMedia(body.media);
      coverImageUrl = normalizedMedia.coverImageUrl;
    } else {
      if (imageUrl && imageUrl.length > 255) {
        return jsonError('Image URL must be 255 characters or fewer.', 400);
      }
      if (imageUrl && !/^https:\/\/res\.cloudinary\.com\/ou0npwh8\//i.test(imageUrl)) {
        return jsonError('Image URL must start with https://res.cloudinary.com/ou0npwh8/.', 400);
      }
    }
    if (variants.length === 0) {
      return jsonError('Please add at least one product variant (size, color, SKU).', 400);
    }

    // Validate SKUs unique inside payload
    const seenSkus = new Set();
    const cleanVariants = [];
    for (const v of variants) {
      const size = String(v.size || '').trim();
      const color = String(v.color || '').trim();
      const sku = String(v.sku || '').trim().toUpperCase();
      const stockQty = Math.max(0, Math.floor(Number(v.stockQty || 0)));
      const lowStockThreshold = Math.max(0, Math.floor(Number(v.lowStockThreshold ?? 5)));

      if (!sku) {
        return jsonError('Every variant must have a unique SKU.', 400);
      }
      if (sku.length > 50) {
        return jsonError(`SKU "${sku}" exceeds 50 characters.`, 400);
      }
      if (seenSkus.has(sku)) {
        return jsonError(`Duplicate SKU "${sku}" in your variant list.`, 400);
      }
      seenSkus.add(sku);
      cleanVariants.push({ size, color, sku, stockQty, lowStockThreshold });
    }

    const created = await withTransaction(async (tx) => {
      // Check SKUs against DB
      for (const v of cleanVariants) {
        const dup = await new sql.Request(tx)
          .input('SKU', sql.NVarChar(50), v.sku)
          .query('SELECT VariantID FROM dbo.ProductVariants WHERE UPPER(SKU) = @SKU');
        if (dup.recordset.length > 0) {
          throw createHttpError(`SKU "${v.sku}" is already in use by another product.`, 409);
        }
      }

      const pRes = await new sql.Request(tx)
        .input('ProductName', sql.NVarChar(150), productName)
        .input('CategoryID', sql.Int, categoryId)
        .input('SupplierID', sql.Int, supplierId)
        .input('Description', sql.NVarChar(sql.MAX), description || null)
        .input('CostPrice', sql.Decimal(10, 2), costPrice)
        .input('SellingPrice', sql.Decimal(10, 2), sellingPrice)
        .input('ImageUrl', sql.NVarChar(255), coverImageUrl || null)
        .query(`
          INSERT INTO dbo.Products (ProductName, CategoryID, SupplierID, Description, CostPrice, SellingPrice, ImageUrl, IsActive)
          OUTPUT INSERTED.*
          VALUES (@ProductName, @CategoryID, @SupplierID, @Description, @CostPrice, @SellingPrice, @ImageUrl, 1)
        `);

      const product = pRes.recordset[0];
      const insertedMedia = [];

      if (normalizedMedia && normalizedMedia.items.length > 0) {
        for (const m of normalizedMedia.items) {
          const mRes = await new sql.Request(tx)
            .input('ProductId', sql.Int, product.ProductID)
            .input('MediaType', sql.VarChar(10), m.mediaType)
            .input('MediaUrl', sql.NVarChar(500), m.mediaUrl)
            .input('ColorName', sql.NVarChar(100), m.colorName)
            .input('SortOrder', sql.Int, m.sortOrder)
            .query(`
              INSERT INTO dbo.ProductMedia (ProductId, MediaType, MediaUrl, ColorName, SortOrder)
              OUTPUT INSERTED.*
              VALUES (@ProductId, @MediaType, @MediaUrl, @ColorName, @SortOrder)
            `);
          insertedMedia.push(mRes.recordset[0]);
        }
      } else if (!hasMedia && coverImageUrl) {
        const mRes = await new sql.Request(tx)
          .input('ProductId', sql.Int, product.ProductID)
          .input('MediaType', sql.VarChar(10), 'image')
          .input('MediaUrl', sql.NVarChar(500), coverImageUrl)
          .input('ColorName', sql.NVarChar(100), null)
          .input('SortOrder', sql.Int, 0)
          .query(`
            INSERT INTO dbo.ProductMedia (ProductId, MediaType, MediaUrl, ColorName, SortOrder)
            OUTPUT INSERTED.*
            VALUES (@ProductId, @MediaType, @MediaUrl, @ColorName, @SortOrder)
          `);
        insertedMedia.push(mRes.recordset[0]);
      }

      const insertedVariants = [];

      for (const v of cleanVariants) {
        const vRes = await new sql.Request(tx)
          .input('ProductID', sql.Int, product.ProductID)
          .input('Size', sql.NVarChar(20), v.size || null)
          .input('Color', sql.NVarChar(30), v.color || null)
          .input('SKU', sql.NVarChar(50), v.sku)
          .input('StockQty', sql.Int, v.stockQty)
          .input('LowStockThreshold', sql.Int, v.lowStockThreshold)
          .query(`
            INSERT INTO dbo.ProductVariants (ProductID, Size, Color, SKU, StockQty, LowStockThreshold)
            OUTPUT INSERTED.*
            VALUES (@ProductID, @Size, @Color, @SKU, @StockQty, @LowStockThreshold)
          `);
        const row = vRes.recordset[0];
        insertedVariants.push(row);

        if (v.stockQty > 0) {
          await new sql.Request(tx)
            .input('VariantID', sql.Int, row.VariantID)
            .input('ChangeType', sql.NVarChar(30), 'Stock-In')
            .input('QuantityChanged', sql.Int, v.stockQty)
            .input('Reason', sql.NVarChar(255), 'Initial stock on product creation')
            .input('UpdatedBy', sql.Int, user.UserID)
            .query(`
              INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
              VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
            `);
        }
      }

      return { ...product, variants: insertedVariants, media: insertedMedia };
    });

    return NextResponse.json({ product: created }, { status: 201 });
  } catch (err) {
    console.error('Products POST error:', err.message);
    const mapped = mapSqlError(err, 'Failed to create product.');
    return jsonError(mapped.message, mapped.status);
  }
}
