import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getPool, sql } from '@/lib/db';

export const AUTH_COOKIE_NAME = 'onek_session';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not configured.');
  }
  return secret;
}

export async function hashPassword(plainPassword) {
  return bcrypt.hash(String(plainPassword), 10);
}

export async function verifyPassword(plainPassword, hash) {
  return bcrypt.compare(String(plainPassword), String(hash));
}

export function signSessionToken(payload) {
  return jwt.sign(
    {
      sub: Number(payload.UserID),
      role: payload.RoleName,
      email: payload.Email,
    },
    getJwtSecret(),
    { expiresIn: TOKEN_TTL_SECONDS }
  );
}

export function verifySessionToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, getJwtSecret());
  } catch {
    return null;
  }
}

export function getCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: TOKEN_TTL_SECONDS,
  };
}

export function setAuthCookie(response, token) {
  response.cookies.set(AUTH_COOKIE_NAME, token, getCookieOptions());
  return response;
}

export function clearAuthCookie(response) {
  response.cookies.set(AUTH_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}

/**
 * Always checks the live database for user existence, IsActive status, and current RoleName.
 * Never returns PasswordHash.
 */
export async function getCurrentUser(request) {
  let token = null;
  if (request && request.cookies && typeof request.cookies.get === 'function') {
    token = request.cookies.get(AUTH_COOKIE_NAME)?.value || null;
  } else {
    const store = await cookies();
    token = store.get(AUTH_COOKIE_NAME)?.value || null;
  }

  const decoded = verifySessionToken(token);
  if (!decoded?.sub) return null;

  const userId = Number(decoded.sub);
  if (!Number.isInteger(userId) || userId <= 0) return null;

  const pool = await getPool();
  const result = await pool
    .request()
    .input('UserID', sql.Int, userId)
    .query(`
      SELECT
        u.UserID,
        u.FullName,
        u.Email,
        u.Phone,
        u.AvatarUrl,
        u.RoleID,
        r.RoleName,
        u.IsActive,
        u.CreatedAt,
        ISNULL(us.MustChangePassword, 0) AS MustChangePassword,
        ISNULL(us.EmailVerified, 0) AS EmailVerified,
        ISNULL(us.AuthProvider, N'password') AS AuthProvider
      FROM dbo.Users u
      INNER JOIN dbo.Roles r ON u.RoleID = r.RoleID
      LEFT JOIN dbo.UserSecurity us ON u.UserID = us.UserID
      WHERE u.UserID = @UserID
    `);

  const row = result.recordset[0];
  if (!row || !row.IsActive) return null;

  return {
    UserID: row.UserID,
    FullName: row.FullName,
    Email: row.Email,
    Phone: row.Phone || '',
    AvatarUrl: row.AvatarUrl || null,
    RoleID: row.RoleID,
    RoleName: row.RoleName,
    IsActive: Boolean(row.IsActive),
    CreatedAt: row.CreatedAt,
    MustChangePassword: Boolean(row.MustChangePassword),
    EmailVerified: Boolean(row.EmailVerified),
    AuthProvider: row.AuthProvider || 'password',
  };
}

/**
 * Authoritative API route guard.
 * Returns { user } on success, or { error: NextResponse } on 401/403.
 */
export async function requireAuth(request, allowedRoles = null) {
  let user;
  try {
    user = await getCurrentUser(request);
  } catch (err) {
    console.error('Auth lookup error:', err.message);
    return {
      user: null,
      error: NextResponse.json(
        { error: 'Authentication service unavailable.' },
        { status: 500 }
      ),
    };
  }

  if (!user) {
    return {
      user: null,
      error: NextResponse.json(
        { error: 'Authentication required. Please sign in.' },
        { status: 401 }
      ),
    };
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    if (!allowedRoles.includes(user.RoleName)) {
      return {
        user: null,
        error: NextResponse.json(
          { error: 'You do not have permission to perform this action.' },
          { status: 403 }
        ),
      };
    }
  }

  return { user, error: null };
}
