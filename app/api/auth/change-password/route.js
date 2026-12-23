import { NextResponse } from 'next/server';
import { hashPassword, requireAuth, verifyPassword } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { jsonError } from '@/lib/http';

export const runtime = 'nodejs';

export async function POST(request) {
  const { user, error } = await requireAuth(request);
  if (error) return error;

  if (user.AuthProvider === 'google') {
    return jsonError(
      'This account uses Google Sign-In and does not have a password. Manage your security settings in your Google account.',
      400
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');

    if (!currentPassword || !newPassword) {
      return jsonError('Current password and new password are required.', 400);
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return jsonError('New password must be at least 8 characters long.', 400);
    }
    if (currentPassword === newPassword) {
      return jsonError('New password must be different from your current password.', 400);
    }

    const pool = await getPool();
    const res = await pool
      .request()
      .input('UserID', sql.Int, user.UserID)
      .query('SELECT PasswordHash FROM dbo.Users WHERE UserID = @UserID');

    const row = res.recordset[0];
    if (!row) return jsonError('User not found.', 404);

    const valid = await verifyPassword(currentPassword, row.PasswordHash);
    if (!valid) {
      return jsonError('Current password is incorrect.', 400);
    }

    const newHash = await hashPassword(newPassword);

    await withTransaction(async (tx) => {
      await new sql.Request(tx)
        .input('UserID', sql.Int, user.UserID)
        .input('PasswordHash', sql.NVarChar(255), newHash)
        .query('UPDATE dbo.Users SET PasswordHash = @PasswordHash WHERE UserID = @UserID');

      const secExists = await new sql.Request(tx)
        .input('UserID', sql.Int, user.UserID)
        .query('SELECT UserID FROM dbo.UserSecurity WHERE UserID = @UserID');

      if (secExists.recordset.length > 0) {
        await new sql.Request(tx)
          .input('UserID', sql.Int, user.UserID)
          .query(`
            UPDATE dbo.UserSecurity
            SET MustChangePassword = 0, PasswordChangedAt = GETDATE(), UpdatedAt = GETDATE()
            WHERE UserID = @UserID
          `);
      } else {
        await new sql.Request(tx)
          .input('UserID', sql.Int, user.UserID)
          .query(`
            INSERT INTO dbo.UserSecurity (UserID, MustChangePassword, PasswordChangedAt)
            VALUES (@UserID, 0, GETDATE())
          `);
      }
    });

    return NextResponse.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    console.error('Change password error:', err.message);
    return jsonError('Unable to update password right now.', 500);
  }
}
