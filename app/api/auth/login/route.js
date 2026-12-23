import { NextResponse } from 'next/server';
import { getPool, sql } from '@/lib/db';
import { setAuthCookie, signSessionToken, verifyPassword } from '@/lib/auth';
import {
  checkLoginRateLimit,
  clearLoginAttempts,
  getClientIp,
  recordFailedLogin,
} from '@/lib/rateLimit';
import { isValidEmail, jsonError } from '@/lib/http';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return jsonError('Email and password are required.', 400);
    }
    if (!isValidEmail(email)) {
      return jsonError('Please enter a valid email address.', 400);
    }

    const rateKey = `${getClientIp(request)}:${email}`;
    const rate = checkLoginRateLimit(rateKey);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed login attempts. Try again in ${Math.ceil(
            rate.retryAfterSec / 60
          )} minute(s).`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSec) },
        }
      );
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('Email', sql.NVarChar(100), email)
      .query(`
        SELECT
          u.UserID,
          u.FullName,
          u.Email,
          u.PasswordHash,
          u.Phone,
          u.RoleID,
          r.RoleName,
          u.IsActive,
          ISNULL(us.MustChangePassword, 0) AS MustChangePassword,
          ISNULL(us.EmailVerified, 0) AS EmailVerified,
          ISNULL(us.AuthProvider, N'password') AS AuthProvider
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON u.RoleID = r.RoleID
        LEFT JOIN dbo.UserSecurity us ON u.UserID = us.UserID
        WHERE LOWER(u.Email) = @Email
      `);

    const user = result.recordset[0];
    if (!user) {
      recordFailedLogin(rateKey);
      return jsonError('Invalid email or password.', 401);
    }

    const valid = await verifyPassword(password, user.PasswordHash);
    if (!valid) {
      recordFailedLogin(rateKey);
      return jsonError('Invalid email or password.', 401);
    }

    if (!user.IsActive) {
      return jsonError('This account has been deactivated. Please contact the store administrator.', 403);
    }

    clearLoginAttempts(rateKey);

    const token = signSessionToken(user);
    const safeUser = {
      UserID: user.UserID,
      FullName: user.FullName,
      Email: user.Email,
      Phone: user.Phone || '',
      RoleID: user.RoleID,
      RoleName: user.RoleName,
      MustChangePassword: Boolean(user.MustChangePassword),
      EmailVerified: Boolean(user.EmailVerified),
      AuthProvider: user.AuthProvider || 'password',
    };

    const res = NextResponse.json({ user: safeUser });
    setAuthCookie(res, token);
    return res;
  } catch (err) {
    console.error('Login error:', err.message);
    return jsonError('Unable to sign in right now. Please try again.', 500);
  }
}
