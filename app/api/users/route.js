import { NextResponse } from 'next/server';
import { hashPassword, requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { PERMISSIONS, ROLES } from '@/lib/permissions';
import { createHttpError, isValidEmail, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const customersOnly = searchParams.get('customersOnly') === 'true';

  // Staff can view customers directory; only Admin can list/manage all users & roles
  const { error } = await requireAuth(
    request,
    customersOnly ? PERMISSIONS.VIEW_CUSTOMERS : PERMISSIONS.MANAGE_USERS
  );
  if (error) return error;

  try {
    const search = (searchParams.get('search') || '').trim();
    const roleFilter = (searchParams.get('role') || '').trim();

    const pool = await getPool();
    const req = pool.request();
    const where = [];

    if (customersOnly) {
      where.push("r.RoleName = 'Customer'");
    } else if (roleFilter) {
      req.input('RoleName', sql.NVarChar(50), roleFilter);
      where.push('r.RoleName = @RoleName');
    }

    if (search) {
      req.input('Search', sql.NVarChar(120), `%${search}%`);
      where.push('(u.FullName LIKE @Search OR u.Email LIKE @Search OR u.Phone LIKE @Search)');
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const res = await req.query(`
      SELECT
        u.UserID,
        u.FullName,
        u.Email,
        u.Phone,
        u.RoleID,
        r.RoleName,
        u.IsActive,
        u.CreatedAt,
        ISNULL(us.MustChangePassword, 0) AS MustChangePassword,
        ISNULL(ord.OrderCount, 0) AS OrderCount,
        ISNULL(ord.TotalSpent, 0) AS TotalSpent,
        ord.LastOrderDate
      FROM dbo.Users u
      INNER JOIN dbo.Roles r ON u.RoleID = r.RoleID
      LEFT JOIN dbo.UserSecurity us ON u.UserID = us.UserID
      LEFT JOIN (
        SELECT CustomerID, COUNT(*) AS OrderCount, SUM(TotalAmount) AS TotalSpent, MAX(OrderDate) AS LastOrderDate
        FROM dbo.Orders
        WHERE CustomerID IS NOT NULL AND OrderStatus <> 'Cancelled'
        GROUP BY CustomerID
      ) ord ON u.UserID = ord.CustomerID
      ${whereSql}
      ORDER BY u.CreatedAt DESC, u.UserID DESC
    `);

    const rolesRes = await pool.request().query('SELECT RoleID, RoleName FROM dbo.Roles ORDER BY RoleID');

    return NextResponse.json({
      users: res.recordset,
      roles: rolesRes.recordset,
    });
  } catch (err) {
    console.error('Users GET error:', err.message);
    return jsonError('Failed to load users.', 500);
  }
}

export async function POST(request) {
  const { error } = await requireAuth(request, PERMISSIONS.MANAGE_USERS);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const roleId = parsePositiveInt(body.roleId);
    const mustChangePassword = Boolean(body.mustChangePassword);

    if (fullName.length < 2 || fullName.length > 100) {
      return jsonError('Full name must be between 2 and 100 characters.', 400);
    }
    if (!isValidEmail(email)) return jsonError('Please enter a valid email address.', 400);
    if (password.length < 6) return jsonError('Temporary password must be at least 6 characters.', 400);
    if (!roleId) return jsonError('Please select a valid role.', 400);

    const passwordHash = await hashPassword(password);

    const created = await withTransaction(async (tx) => {
      const roleCheck = await new sql.Request(tx)
        .input('RoleID', sql.Int, roleId)
        .query('SELECT RoleID, RoleName FROM dbo.Roles WHERE RoleID = @RoleID');
      if (!roleCheck.recordset[0]) throw createHttpError('Selected role does not exist.', 400);

      const dup = await new sql.Request(tx)
        .input('Email', sql.NVarChar(100), email)
        .query('SELECT UserID FROM dbo.Users WHERE LOWER(Email) = @Email');
      if (dup.recordset.length > 0) {
        throw createHttpError('A user with this email already exists.', 409);
      }

      const ins = await new sql.Request(tx)
        .input('FullName', sql.NVarChar(100), fullName)
        .input('Email', sql.NVarChar(100), email)
        .input('PasswordHash', sql.NVarChar(255), passwordHash)
        .input('Phone', sql.NVarChar(20), phone || null)
        .input('RoleID', sql.Int, roleId)
        .query(`
          INSERT INTO dbo.Users (FullName, Email, PasswordHash, Phone, RoleID, IsActive)
          OUTPUT INSERTED.UserID, INSERTED.FullName, INSERTED.Email, INSERTED.Phone, INSERTED.RoleID, INSERTED.IsActive, INSERTED.CreatedAt
          VALUES (@FullName, @Email, @PasswordHash, @Phone, @RoleID, 1)
        `);
      const row = ins.recordset[0];

      await new sql.Request(tx)
        .input('UserID', sql.Int, row.UserID)
        .input('MustChange', sql.Bit, mustChangePassword ? 1 : 0)
        .query(`
          INSERT INTO dbo.UserSecurity (UserID, MustChangePassword)
          VALUES (@UserID, @MustChange)
        `);

      return { ...row, RoleName: roleCheck.recordset[0].RoleName, MustChangePassword: mustChangePassword };
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    console.error('Users POST error:', err.message);
    const mapped = mapSqlError(err, 'Failed to create user.');
    return jsonError(mapped.message, mapped.status);
  }
}
