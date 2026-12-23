import { NextResponse } from 'next/server';
import { getPool, sql, withTransaction } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { jsonError } from '@/lib/http';

export const runtime = 'nodejs';

const SAMPLE_PRODUCTS = [
  {
    name: 'Pratunam Heavyweight Oversized Tee',
    category: 'T-Shirts',
    supplier: 'Siam Apparel Co.',
    description:
      'Relaxed drop-shoulder silhouette crafted from 240 GSM combed cotton imported from Bangkok. Breathable weave tailored for Kurunegala weather.',
    costPrice: 1450,
    sellingPrice: 2850,
    imageUrl: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80',
    variants: [
      { size: 'M', color: 'Off-White', sku: 'OK-TS-001-OW-M', qty: 18 },
      { size: 'L', color: 'Off-White', sku: 'OK-TS-001-OW-L', qty: 14 },
      { size: 'M', color: 'Obsidian', sku: 'OK-TS-001-BK-M', qty: 20 },
      { size: 'L', color: 'Obsidian', sku: 'OK-TS-001-BK-L', qty: 4 },
    ],
  },
  {
    name: 'Bangkok Linen Resort Shirt',
    category: 'Shirts',
    supplier: 'Platinum Fashion Direct',
    description:
      'Lightweight linen-cotton button-down with a crisp camp collar. Easy to dress up for evenings or keep casual over trousers.',
    costPrice: 2100,
    sellingPrice: 4200,
    imageUrl: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=80',
    variants: [
      { size: 'S', color: 'Sand', sku: 'OK-SH-001-SD-S', qty: 10 },
      { size: 'M', color: 'Sand', sku: 'OK-SH-001-SD-M', qty: 15 },
      { size: 'L', color: 'Terracotta', sku: 'OK-SH-001-TC-L', qty: 12 },
    ],
  },
  {
    name: 'Silky Pleated Midi Skirt',
    category: 'Skirts',
    supplier: 'Platinum Fashion Direct',
    description:
      'Fluid knife-pleat midi skirt with an elasticated satin waistband that drapes cleanly from morning errands to dinner.',
    costPrice: 1950,
    sellingPrice: 3950,
    imageUrl: 'https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?auto=format&fit=crop&w=900&q=80',
    variants: [
      { size: 'S', color: 'Champagne', sku: 'OK-SK-001-CH-S', qty: 8 },
      { size: 'M', color: 'Champagne', sku: 'OK-SK-001-CH-M', qty: 12 },
      { size: 'M', color: 'Obsidian', sku: 'OK-SK-001-BK-M', qty: 3 },
    ],
  },
  {
    name: 'Tailored Wide-Leg Chino Trousers',
    category: 'Trousers',
    supplier: 'Siam Apparel Co.',
    description:
      'High-waisted wide-leg cut with soft pressed front creases and breathable cotton-twill finish imported directly from Thailand.',
    costPrice: 2450,
    sellingPrice: 4850,
    imageUrl: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=900&q=80',
    variants: [
      { size: '30', color: 'Olive', sku: 'OK-TR-001-OL-30', qty: 11 },
      { size: '32', color: 'Olive', sku: 'OK-TR-001-OL-32', qty: 14 },
      { size: '32', color: 'Obsidian', sku: 'OK-TR-001-BK-32', qty: 9 },
      { size: '34', color: 'Obsidian', sku: 'OK-TR-001-BK-34', qty: 6 },
    ],
  },
  {
    name: 'Minimalist Strappy Leather Slippers',
    category: 'Slippers',
    supplier: 'Chatuchak Craft Studio',
    description:
      'Cushioned footbed and soft matte straps engineered for all-day comfort. A Bangkok boutique staple for effortless warm-weather styling.',
    costPrice: 1250,
    sellingPrice: 2650,
    imageUrl: 'https://images.unsplash.com/photo-1603487742131-4160ec999306?auto=format&fit=crop&w=900&q=80',
    variants: [
      { size: '37', color: 'Camel', sku: 'OK-SL-001-CM-37', qty: 12 },
      { size: '38', color: 'Camel', sku: 'OK-SL-001-CM-38', qty: 15 },
      { size: '39', color: 'Obsidian', sku: 'OK-SL-001-BK-39', qty: 10 },
    ],
  },
  {
    name: 'Structured Woven Tote Bag',
    category: 'Bags',
    supplier: 'Chatuchak Craft Studio',
    description:
      'Architectural day tote with vegan leather trim, magnetic clasp, and interior zip pocket sized for daily essentials.',
    costPrice: 2200,
    sellingPrice: 4600,
    imageUrl: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=80',
    variants: [
      { size: 'One Size', color: 'Cognac', sku: 'OK-BG-001-CG-OS', qty: 10 },
      { size: 'One Size', color: 'Obsidian', sku: 'OK-BG-001-BK-OS', qty: 7 },
    ],
  },
  {
    name: 'Gold-Plated Everyday Hoop & Lip Tint Set',
    category: 'Accessories & Makeup',
    supplier: 'BKK Beauty & Style',
    description:
      'Tarnish-resistant sculpted gold hoops paired with a sheer terracotta velvet lip tint curated from Bangkok indie beauty counters.',
    costPrice: 950,
    sellingPrice: 2150,
    imageUrl: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=900&q=80',
    variants: [
      { size: 'One Size', color: 'Warm Gold / Rose', sku: 'OK-AC-001-GR-OS', qty: 22 },
      { size: 'One Size', color: 'Warm Gold / Terracotta', sku: 'OK-AC-001-GT-OS', qty: 18 },
    ],
  },
  {
    name: 'Boxy Cropped Oxford Shirt',
    category: 'Shirts',
    supplier: 'Siam Apparel Co.',
    description:
      'Modern boxy cut in crisp washed oxford cotton with mother-of-pearl style buttons and subtle tonal stitching.',
    costPrice: 1850,
    sellingPrice: 3650,
    imageUrl: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=900&q=80',
    variants: [
      { size: 'S', color: 'Sky Blue', sku: 'OK-SH-002-SB-S', qty: 9 },
      { size: 'M', color: 'Sky Blue', sku: 'OK-SH-002-SB-M', qty: 11 },
      { size: 'M', color: 'White', sku: 'OK-SH-002-WH-M', qty: 5 },
    ],
  },
];

export async function POST() {
  if (process.env.NODE_ENV === 'production') {
    return jsonError('Seed endpoint is disabled in production.', 403);
  }

  try {
    const pool = await getPool();

    const adminRoleRes = await pool
      .request()
      .query(`SELECT RoleID FROM dbo.Roles WHERE RoleName = 'Admin'`);
    const adminRoleId = adminRoleRes.recordset[0]?.RoleID;
    if (!adminRoleId) {
      return jsonError('Admin role not found in Roles table.', 500);
    }

    const counts = await pool.request().query(`
      SELECT
        (SELECT COUNT(*) FROM dbo.Users WHERE RoleID = ${Number(adminRoleId)}) AS AdminCount,
        (SELECT COUNT(*) FROM dbo.Products) AS ProductCount
    `);

    const { AdminCount, ProductCount } = counts.recordset[0];
    if (AdminCount > 0 || ProductCount > 0) {
      return jsonError(
        `Seed skipped: database already has ${AdminCount} Admin user(s) and ${ProductCount} product(s).`,
        409
      );
    }

    const adminHash = await hashPassword('Admin@123');

    const result = await withTransaction(async (tx) => {
      // 1. Default Admin (MustChangePassword = 1)
      const adminInsert = await new sql.Request(tx)
        .input('FullName', sql.NVarChar(100), 'ONE-K Admin')
        .input('Email', sql.NVarChar(100), 'admin@onek.lk')
        .input('PasswordHash', sql.NVarChar(255), adminHash)
        .input('Phone', sql.NVarChar(20), '+94 37 222 0000')
        .input('RoleID', sql.Int, adminRoleId)
        .query(`
          INSERT INTO dbo.Users (FullName, Email, PasswordHash, Phone, RoleID, IsActive)
          OUTPUT INSERTED.UserID
          VALUES (@FullName, @Email, @PasswordHash, @Phone, @RoleID, 1)
        `);
      const adminUserId = adminInsert.recordset[0].UserID;

      await new sql.Request(tx)
        .input('UserID', sql.Int, adminUserId)
        .query(`
          INSERT INTO dbo.UserSecurity (UserID, MustChangePassword)
          VALUES (@UserID, 1)
        `);

      // 2. Suppliers (Bangkok, Thailand)
      const suppliersData = [
        { name: 'Siam Apparel Co.', contact: 'Niran Wattana', phone: '+66 2 555 0101', email: 'orders@siamapparel.example', country: 'Thailand' },
        { name: 'Platinum Fashion Direct', contact: 'Ploy Srisuk', phone: '+66 2 555 0102', email: 'wholesale@platinumdirect.example', country: 'Thailand' },
        { name: 'Chatuchak Craft Studio', contact: 'Arthit Chai', phone: '+66 2 555 0103', email: 'hello@chatuchakcraft.example', country: 'Thailand' },
        { name: 'BKK Beauty & Style', contact: 'Mina Rattana', phone: '+66 2 555 0104', email: 'sales@bkkbeauty.example', country: 'Thailand' },
      ];

      const supplierMap = {};
      for (const s of suppliersData) {
        const sRes = await new sql.Request(tx)
          .input('SupplierName', sql.NVarChar(100), s.name)
          .input('ContactPerson', sql.NVarChar(100), s.contact)
          .input('Phone', sql.NVarChar(20), s.phone)
          .input('Email', sql.NVarChar(100), s.email)
          .input('Country', sql.NVarChar(50), s.country)
          .query(`
            INSERT INTO dbo.Suppliers (SupplierName, ContactPerson, Phone, Email, Country)
            OUTPUT INSERTED.SupplierID
            VALUES (@SupplierName, @ContactPerson, @Phone, @Email, @Country)
          `);
        supplierMap[s.name] = sRes.recordset[0].SupplierID;
      }

      // 3. Map existing categories
      const catRes = await new sql.Request(tx).query(
        'SELECT CategoryID, CategoryName FROM dbo.Categories'
      );
      const catMap = {};
      for (const c of catRes.recordset) {
        catMap[c.CategoryName] = c.CategoryID;
      }

      // 4. Sample Products, Variants & Stock-In logs
      let productCount = 0;
      let variantCount = 0;

      for (const p of SAMPLE_PRODUCTS) {
        const categoryId = catMap[p.category];
        if (!categoryId) continue;
        const supplierId = supplierMap[p.supplier] || null;

        const pRes = await new sql.Request(tx)
          .input('ProductName', sql.NVarChar(150), p.name)
          .input('CategoryID', sql.Int, categoryId)
          .input('SupplierID', sql.Int, supplierId)
          .input('Description', sql.NVarChar(sql.MAX), p.description)
          .input('CostPrice', sql.Decimal(10, 2), p.costPrice)
          .input('SellingPrice', sql.Decimal(10, 2), p.sellingPrice)
          .input('ImageUrl', sql.NVarChar(255), p.imageUrl)
          .query(`
            INSERT INTO dbo.Products (ProductName, CategoryID, SupplierID, Description, CostPrice, SellingPrice, ImageUrl, IsActive)
            OUTPUT INSERTED.ProductID
            VALUES (@ProductName, @CategoryID, @SupplierID, @Description, @CostPrice, @SellingPrice, @ImageUrl, 1)
          `);
        const productId = pRes.recordset[0].ProductID;
        productCount += 1;

        for (const v of p.variants) {
          const vRes = await new sql.Request(tx)
            .input('ProductID', sql.Int, productId)
            .input('Size', sql.NVarChar(20), v.size)
            .input('Color', sql.NVarChar(30), v.color)
            .input('SKU', sql.NVarChar(50), v.sku)
            .input('StockQty', sql.Int, v.qty)
            .input('LowStockThreshold', sql.Int, 5)
            .query(`
              INSERT INTO dbo.ProductVariants (ProductID, Size, Color, SKU, StockQty, LowStockThreshold)
              OUTPUT INSERTED.VariantID
              VALUES (@ProductID, @Size, @Color, @SKU, @StockQty, @LowStockThreshold)
            `);
          const variantId = vRes.recordset[0].VariantID;
          variantCount += 1;

          await new sql.Request(tx)
            .input('VariantID', sql.Int, variantId)
            .input('ChangeType', sql.NVarChar(30), 'Stock-In')
            .input('QuantityChanged', sql.Int, v.qty)
            .input('Reason', sql.NVarChar(255), 'Initial seed stock from Bangkok shipment')
            .input('UpdatedBy', sql.Int, adminUserId)
            .query(`
              INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
              VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
            `);
        }
      }

      return {
        adminEmail: 'admin@onek.lk',
        suppliersCreated: suppliersData.length,
        productsCreated: productCount,
        variantsCreated: variantCount,
      };
    });

    return NextResponse.json(
      {
        message:
          'Seed completed successfully. Please log in with admin@onek.lk and change your password immediately.',
        ...result,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Seed error:', err.message);
    return jsonError(`Seed failed: ${err.message}`, 500);
  }
}
