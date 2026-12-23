import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql } from '@/lib/db';
import { PERMISSIONS } from '@/lib/permissions';
import { isValidEmail, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request, { params }) {
  const { error } = await requireAuth(request, PERMISSIONS.MANAGE_SUPPLIERS);
  if (error) return error;

  const { id } = await params;
  const supplierId = parsePositiveInt(id);
  if (!supplierId) return jsonError('Invalid supplier ID.', 400);

  try {
    const pool = await getPool();
    const res = await pool
      .request()
      .input('SupplierID', sql.Int, supplierId)
      .query(`
        SELECT s.*,
          (SELECT COUNT(*) FROM dbo.Products p WHERE p.SupplierID = s.SupplierID) AS ProductCount
        FROM dbo.Suppliers s
        WHERE s.SupplierID = @SupplierID
      `);
    const supplier = res.recordset[0];
    if (!supplier) return jsonError('Supplier not found.', 404);

    const productsRes = await pool
      .request()
      .input('SupplierID', sql.Int, supplierId)
      .query(`
        SELECT ProductID, ProductName, CostPrice, SellingPrice, IsActive, CreatedAt
        FROM dbo.Products
        WHERE SupplierID = @SupplierID
        ORDER BY ProductName
      `);

    return NextResponse.json({ supplier, products: productsRes.recordset });
  } catch (err) {
    console.error('Supplier GET error:', err.message);
    return jsonError('Failed to load supplier.', 500);
  }
}

export async function PUT(request, { params }) {
  const { error } = await requireAuth(request, PERMISSIONS.MANAGE_SUPPLIERS);
  if (error) return error;

  const { id } = await params;
  const supplierId = parsePositiveInt(id);
  if (!supplierId) return jsonError('Invalid supplier ID.', 400);

  try {
    const body = await request.json().catch(() => ({}));
    const supplierName = String(body.supplierName || '').trim();
    const contactPerson = String(body.contactPerson || '').trim();
    const phone = String(body.phone || '').trim();
    const email = String(body.email || '').trim();
    const country = String(body.country || 'Thailand').trim();

    if (!supplierName || supplierName.length > 100) {
      return jsonError('Supplier name is required (max 100 characters).', 400);
    }
    if (email && !isValidEmail(email)) {
      return jsonError('Please enter a valid email address.', 400);
    }

    const pool = await getPool();
    const res = await pool
      .request()
      .input('SupplierID', sql.Int, supplierId)
      .input('SupplierName', sql.NVarChar(100), supplierName)
      .input('ContactPerson', sql.NVarChar(100), contactPerson || null)
      .input('Phone', sql.NVarChar(20), phone || null)
      .input('Email', sql.NVarChar(100), email || null)
      .input('Country', sql.NVarChar(50), country || 'Thailand')
      .query(`
        UPDATE dbo.Suppliers
        SET SupplierName = @SupplierName,
            ContactPerson = @ContactPerson,
            Phone = @Phone,
            Email = @Email,
            Country = @Country
        OUTPUT INSERTED.*
        WHERE SupplierID = @SupplierID
      `);

    if (!res.recordset[0]) return jsonError('Supplier not found.', 404);
    return NextResponse.json({ supplier: res.recordset[0] });
  } catch (err) {
    console.error('Supplier PUT error:', err.message);
    const mapped = mapSqlError(err, 'Failed to update supplier.');
    return jsonError(mapped.message, mapped.status);
  }
}

export async function DELETE(request, { params }) {
  const { error } = await requireAuth(request, PERMISSIONS.MANAGE_SUPPLIERS);
  if (error) return error;

  const { id } = await params;
  const supplierId = parsePositiveInt(id);
  if (!supplierId) return jsonError('Invalid supplier ID.', 400);

  try {
    const pool = await getPool();
    const inUse = await pool
      .request()
      .input('SupplierID', sql.Int, supplierId)
      .query('SELECT COUNT(*) AS Cnt FROM dbo.Products WHERE SupplierID = @SupplierID');

    if (inUse.recordset[0].Cnt > 0) {
      return jsonError(
        'Cannot delete supplier because products are linked to them. Reassign products first.',
        409
      );
    }

    const res = await pool
      .request()
      .input('SupplierID', sql.Int, supplierId)
      .query('DELETE FROM dbo.Suppliers OUTPUT DELETED.SupplierID WHERE SupplierID = @SupplierID');

    if (!res.recordset[0]) return jsonError('Supplier not found.', 404);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Supplier DELETE error:', err.message);
    const mapped = mapSqlError(err, 'Failed to delete supplier.');
    return jsonError(mapped.message, mapped.status);
  }
}
