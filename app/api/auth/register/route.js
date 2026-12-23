import { NextResponse } from 'next/server';
import { getPool, sql, withTransaction } from '@/lib/db';
import { hashPassword, setAuthCookie, signSessionToken } from '@/lib/auth';
import { isValidEmail, jsonError, mapSqlError } from '@/lib/http';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');

    if (fullName.length < 2 || fullName.length > 100) {
      return jsonError('Full name must be between 2 and 100 characters.', 400);
    }
    if (!isValidEmail(email) || email.length > 100) {
      return jsonError('Please enter a valid email address.', 400);
    }
    if (phone && phone.length > 20) {
      return jsonError('Phone number must be 20 characters or fewer.', 400);
    }
    if (password.length < 6 || password.length > 128) {
      return jsonError('Password must be at least 6 characters long.', 400);
    }

    const passwordHash = await hashPassword(password);

    const createdUser = await withTransaction(async (tx) => {
      // ALWAYS force Customer role on self-registration
      const roleRes = await new sql.Request(tx)
        .input('RoleName', sql.NVarChar(50), 'Customer')
        .query('SELECT RoleID, RoleName FROM dbo.Roles WHERE RoleName = @RoleName');

      const customerRole = roleRes.recordset[0];
      if (!customerRole) {
        throw new Error('Customer role is missing in Roles table.');
      }

      const existing = await new sql.Request(tx)
        .input('Email', sql.NVarChar(100), email)
        .query('SELECT UserID FROM dbo.Users WHERE LOWER(Email) = @Email');

      if (existing.recordset.length > 0) {
        const err = new Error('An account with this email already exists.');
        err.statusCode = 409;
        throw err;
      }

      const insertRes = await new sql.Request(tx)
        .input('FullName', sql.NVarChar(100), fullName)
        .input('Email', sql.NVarChar(100), email)
        .input('PasswordHash', sql.NVarChar(255), passwordHash)
        .input('Phone', sql.NVarChar(20), phone || null)
        .input('RoleID', sql.Int, customerRole.RoleID)
        .query(`
          INSERT INTO dbo.Users (FullName, Email, PasswordHash, Phone, RoleID, IsActive)
          OUTPUT INSERTED.UserID, INSERTED.FullName, INSERTED.Email, INSERTED.Phone, INSERTED.RoleID
          VALUES (@FullName, @Email, @PasswordHash, @Phone, @RoleID, 1)
        `);

      const row = insertRes.recordset[0];

      await new sql.Request(tx)
        .input('UserID', sql.Int, row.UserID)
        .query(`
          INSERT INTO dbo.UserSecurity (UserID, MustChangePassword, PasswordChangedAt)
          VALUES (@UserID, 0, GETDATE())
        `);

      return {
        UserID: row.UserID,
        FullName: row.FullName,
        Email: row.Email,
        Phone: row.Phone || '',
        RoleID: row.RoleID,
        RoleName: 'Customer',
        MustChangePassword: false,
      };
    });

    const token = signSessionToken(createdUser);
    const res = NextResponse.json({ user: createdUser }, { status: 201 });
    setAuthCookie(res, token);
    return res;
  } catch (err) {
    console.error('Register error:', err.message);
    const mapped = mapSqlError(err, 'Unable to create account right now.');
    return jsonError(mapped.message, mapped.status);
  }
}
