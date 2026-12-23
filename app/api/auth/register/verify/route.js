import { NextResponse } from 'next/server';
import { getPool, sql, withTransaction } from '@/lib/db';
import { setAuthCookie, signSessionToken } from '@/lib/auth';
import { createHttpError, isValidEmail, jsonError, mapSqlError } from '@/lib/http';
import {
  normalizeEmail,
  OTP_MAX_ATTEMPTS,
  verifyOtpCode,
} from '@/lib/otp';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const code = String(body.code || '').replace(/\D/g, '');

    if (!isValidEmail(email)) {
      return jsonError('Please provide a valid email address.', 400);
    }
    if (code.length !== 6) {
      return jsonError('Please enter the 6-digit verification code.', 400);
    }

    const pool = await getPool();

    const pendingRes = await pool
      .request()
      .input('Email', sql.NVarChar(100), email)
      .query(`
        SELECT
          VerificationID,
          Email,
          FullName,
          Phone,
          PasswordHash,
          OtpHash,
          ExpiresAt,
          Attempts,
          Verified
        FROM dbo.EmailVerifications
        WHERE LOWER(Email) = @Email
      `);

    const pending = pendingRes.recordset[0];
    if (!pending) {
      return jsonError('No pending registration found for this email. Please register again.', 404);
    }
    if (pending.Verified) {
      return jsonError('This email has already been verified. Please sign in.', 409);
    }
    if (!pending.OtpHash || !pending.PasswordHash) {
      return jsonError('Verification code is no longer active. Please request a new code.', 400);
    }
    if (Number(pending.Attempts) >= OTP_MAX_ATTEMPTS) {
      return jsonError(
        'Maximum verification attempts reached for this code. Please request a new code.',
        429
      );
    }

    const now = new Date();
    if (new Date(pending.ExpiresAt).getTime() <= now.getTime()) {
      return jsonError('This verification code has expired. Please request a new code.', 400);
    }

    const match = await verifyOtpCode(code, pending.OtpHash);
    if (!match) {
      // Commit attempt increment outside transaction so it persists!
      const upd = await pool
        .request()
        .input('VerificationID', sql.Int, pending.VerificationID)
        .query(`
          UPDATE dbo.EmailVerifications
          SET Attempts = Attempts + 1,
              OtpHash = CASE WHEN Attempts + 1 >= ${OTP_MAX_ATTEMPTS} THEN NULL ELSE OtpHash END
          OUTPUT INSERTED.Attempts
          WHERE VerificationID = @VerificationID AND Verified = 0
        `);
      const nextAttempts = Number(upd.recordset[0]?.Attempts || pending.Attempts + 1);
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
      if (remaining === 0) {
        return jsonError(
          'Too many incorrect attempts. This code has been invalidated — please request a new code.',
          429
        );
      }
      return jsonError(
        `Incorrect verification code. ${remaining} attempt(s) remaining.`,
        400
      );
    }

    // Single atomic transaction: create Customer, mark verified, clear pending hashes
    const createdUser = await withTransaction(async (tx) => {
      const lockedRes = await new sql.Request(tx)
        .input('VerificationID', sql.Int, pending.VerificationID)
        .query(`
          SELECT VerificationID, Email, FullName, Phone, PasswordHash, OtpHash, ExpiresAt, Attempts, Verified
          FROM dbo.EmailVerifications WITH (UPDLOCK, ROWLOCK)
          WHERE VerificationID = @VerificationID
        `);

      const row = lockedRes.recordset[0];
      if (!row || row.Verified || !row.OtpHash || !row.PasswordHash) {
        throw createHttpError('This verification code has already been used.', 409);
      }
      if (Number(row.Attempts) >= OTP_MAX_ATTEMPTS) {
        throw createHttpError('Too many wrong attempts. Please request a new code.', 429);
      }
      if (new Date(row.ExpiresAt).getTime() <= Date.now()) {
        throw createHttpError('This verification code has expired. Please request a new code.', 400);
      }

      const dupUser = await new sql.Request(tx)
        .input('Email', sql.NVarChar(100), row.Email)
        .query('SELECT UserID FROM dbo.Users WHERE LOWER(Email) = LOWER(@Email)');

      if (dupUser.recordset.length > 0) {
        throw createHttpError('An account with this email already exists. Please sign in.', 409);
      }

      // ALWAYS look up Customer RoleID by role name
      const roleRes = await new sql.Request(tx)
        .input('RoleName', sql.NVarChar(50), 'Customer')
        .query('SELECT RoleID, RoleName FROM dbo.Roles WHERE RoleName = @RoleName');

      const customerRole = roleRes.recordset[0];
      if (!customerRole) {
        throw new Error('Customer role is missing in Roles table.');
      }

      const insertUser = await new sql.Request(tx)
        .input('FullName', sql.NVarChar(100), row.FullName)
        .input('Email', sql.NVarChar(100), row.Email)
        .input('PasswordHash', sql.NVarChar(255), row.PasswordHash)
        .input('Phone', sql.NVarChar(20), row.Phone || null)
        .input('RoleID', sql.Int, customerRole.RoleID)
        .query(`
          INSERT INTO dbo.Users (FullName, Email, PasswordHash, Phone, RoleID, IsActive)
          OUTPUT INSERTED.UserID, INSERTED.FullName, INSERTED.Email, INSERTED.Phone, INSERTED.RoleID
          VALUES (@FullName, @Email, @PasswordHash, @Phone, @RoleID, 1)
        `);

      const newUser = insertUser.recordset[0];

      await new sql.Request(tx)
        .input('UserID', sql.Int, newUser.UserID)
        .query(`
          INSERT INTO dbo.UserSecurity (UserID, MustChangePassword, PasswordChangedAt, EmailVerified, AuthProvider)
          VALUES (@UserID, 0, GETDATE(), 1, N'password')
        `);

      await new sql.Request(tx)
        .input('VerificationID', sql.Int, row.VerificationID)
        .query(`
          UPDATE dbo.EmailVerifications
          SET Verified = 1,
              PasswordHash = NULL,
              OtpHash = NULL
          WHERE VerificationID = @VerificationID
        `);

      return {
        UserID: newUser.UserID,
        FullName: newUser.FullName,
        Email: newUser.Email,
        Phone: newUser.Phone || '',
        RoleID: newUser.RoleID,
        RoleName: customerRole.RoleName,
        MustChangePassword: false,
        EmailVerified: true,
        AuthProvider: 'password',
      };
    });

    const token = signSessionToken(createdUser);
    const res = NextResponse.json({ user: createdUser }, { status: 201 });
    setAuthCookie(res, token);
    return res;
  } catch (err) {
    console.error('Register verify error:', err.message);
    const mapped = mapSqlError(err, 'Unable to verify email code right now.');
    return jsonError(mapped.message, mapped.status);
  }
}
