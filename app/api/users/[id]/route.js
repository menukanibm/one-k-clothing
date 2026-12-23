import { NextResponse } from 'next/server';
import { hashPassword, requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { PERMISSIONS } from '@/lib/permissions';
import { createHttpError, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

export async function PUT(request, { params }) {
  const { user: adminUser, error } = await requireAuth(request, PERMISSIONS.MANAGE_USERS);
  if (error) return error;

  const { id } = await params;
  const targetUserId = parsePositiveInt(id);
  if (!targetUserId) return jsonError('Invalid user ID.', 400);

  try {
    const body = await request.json().catch(() => ({}));
    const fullName = String(body.fullName || '').trim();
    const phone = String(body.phone || '').trim();
    const roleId = parsePositiveInt(body.roleId);
    const isActive = body.isActive === undefined ? true : Boolean(body.isActive);
    const newPassword = body.newPassword ? String(body.newPassword) : '';

    if (fullName.length < 2 || fullName.length > 100) {
      return jsonError('Full name must be between 2 and 100 characters.', 400);
    }
    if (!roleId) return jsonError('Please select a valid role.', 400);
    if (targetUserId === adminUser.UserID && !isActive) {
      return jsonError('You cannot deactivate your own Admin account.', 400);
    }
    if (newPassword && newPassword.length < 6) {
      return jsonError('Reset password must be at least 6 characters.', 400);
    }

    const updated = await withTransaction(async (tx) => {
      const roleCheck = await new sql.Request(tx)
        .input('RoleID', sql.Int, roleId)
        .query('SELECT RoleID, RoleName FROM dbo.Roles WHERE RoleID = @RoleID');
      if (!roleCheck.recordset[0]) throw createHttpError('Selected role does not exist.', 400);

      const res = await new sql.Request(tx)
        .input('UserID', sql.Int, targetUserId)
        .input('FullName', sql.NVarChar(100), fullName)
        .input('Phone', sql.NVarChar(20), phone || null)
        .input('RoleID', sql.Int, roleId)
        .input('IsActive', sql.Bit, isActive ? 1 : 0)
        .query(`
          UPDATE dbo.Users
          SET FullName = @FullName, Phone = @Phone, RoleID = @RoleID, IsActive = @IsActive
          OUTPUT INSERTED.UserID, INSERTED.FullName, INSERTED.Email, INSERTED.Phone, INSERTED.RoleID, INSERTED.IsActive, INSERTED.CreatedAt
          WHERE UserID = @UserID
        `);

      const row = res.recordset[0];
      if (!row) throw createHttpError('User not found.', 404);

      if (newPassword) {
        const hash = await hashPassword(newPassword);
        await new sql.Request(tx)
          .input('UserID', sql.Int, targetUserId)
          .input('PasswordHash', sql.NVarChar(255), hash)
          .query('UPDATE dbo.Users SET PasswordHash = @PasswordHash WHERE UserID = @UserID');

        const secExists = await new sql.Request(tx)
          .input('UserID', sql.Int, targetUserId)
          .query('SELECT UserID FROM dbo.UserSecurity WHERE UserID = @UserID');
        if (secExists.recordset.length > 0) {
          await new sql.Request(tx)
            .input('UserID', sql.Int, targetUserId)
            .query('UPDATE dbo.UserSecurity SET MustChangePassword = 1, UpdatedAt = GETDATE() WHERE UserID = @UserID');
        } else {
          await new sql.Request(tx)
            .input('UserID', sql.Int, targetUserId)
            .query('INSERT INTO dbo.UserSecurity (UserID, MustChangePassword) VALUES (@UserID, 1)');
        }
      }

      return { ...row, RoleName: roleCheck.recordset[0].RoleName };
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error('User PUT error:', err.message);
    const mapped = mapSqlError(err, 'Failed to update user.');
    return jsonError(mapped.message, mapped.status);
  }
}

export async function DELETE(request, { params }) {
  const { user: adminUser, error } = await requireAuth(request, PERMISSIONS.MANAGE_USERS);
  if (error) return error;

  const { id } = await params;
  const targetUserId = parsePositiveInt(id);
  if (!targetUserId) return jsonError('Invalid user ID.', 400);

  if (targetUserId === adminUser.UserID) {
    return jsonError('You cannot deactivate your own account.', 400);
  }

  try {
    const pool = await getPool();
    const res = await pool
      .request()
      .input('UserID', sql.Int, targetUserId)
      .query('UPDATE dbo.Users SET IsActive = 0 OUTPUT INSERTED.UserID WHERE UserID = @UserID');

    if (!res.recordset[0]) return jsonError('User not found.', 404);
    return NextResponse.json({ ok: true, isActive: false });
  } catch (err) {
    console.error('User DELETE error:', err.message);
    return jsonError('Failed to deactivate user.', 500);
  }
}
