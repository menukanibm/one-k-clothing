import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql } from '@/lib/db';
import { PERMISSIONS } from '@/lib/permissions';
import { isValidEmail, jsonError, mapSqlError } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  const { error } = await requireAuth(request, PERMISSIONS.MANAGE_SUPPLIERS);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim();

    const pool = await getPool();
    const req = pool.request();
    let whereClause = '';
    if (search) {
      req.input('Search', sql.NVarChar(120), `%${search}%`);
      whereClause =
        'WHERE s.SupplierName LIKE @Search OR s.ContactPerson LIKE @Search OR s.Country LIKE @Search OR s.Email LIKE @Search';
    }

    const res = await req.query(`
      SELECT
        s.SupplierID,
        s.SupplierName,
        s.ContactPerson,
        s.Phone,
        s.Email,
        s.Country,
        (
          SELECT COUNT(*) FROM dbo.Products p WHERE p.SupplierID = s.SupplierID
        ) AS ProductCount
      FROM dbo.Suppliers s
      ${whereClause}
      ORDER BY s.SupplierName
    `);

    return NextResponse.json({ suppliers: res.recordset });
  } catch (err) {
    console.error('Suppliers GET error:', err.message);
    return jsonError('Failed to load suppliers.', 500);
  }
}

export async function POST(request) {
  const { error } = await requireAuth(request, PERMISSIONS.MANAGE_SUPPLIERS);
  if (error) return error;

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
      .input('SupplierName', sql.NVarChar(100), supplierName)
      .input('ContactPerson', sql.NVarChar(100), contactPerson || null)
      .input('Phone', sql.NVarChar(20), phone || null)
      .input('Email', sql.NVarChar(100), email || null)
      .input('Country', sql.NVarChar(50), country || 'Thailand')
      .query(`
        INSERT INTO dbo.Suppliers (SupplierName, ContactPerson, Phone, Email, Country)
        OUTPUT INSERTED.*
        VALUES (@SupplierName, @ContactPerson, @Phone, @Email, @Country)
      `);

    return NextResponse.json({ supplier: res.recordset[0] }, { status: 201 });
  } catch (err) {
    console.error('Suppliers POST error:', err.message);
    const mapped = mapSqlError(err, 'Failed to create supplier.');
    return jsonError(mapped.message, mapped.status);
  }
}
