import crypto from 'node:crypto';
import { ROLES } from '@/lib/permissions';

export const GOOGLE_STATE_COOKIE = 'onek_google_state';
export const GOOGLE_VERIFIER_COOKIE = 'onek_google_verifier';
export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
export const GOOGLE_USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';

export function getGoogleOAuthConfig() {
  const missing = [];
  if (!process.env.GOOGLE_CLIENT_ID) missing.push('GOOGLE_CLIENT_ID');
  if (!process.env.GOOGLE_CLIENT_SECRET) missing.push('GOOGLE_CLIENT_SECRET');
  if (!process.env.NEXT_PUBLIC_APP_URL) missing.push('NEXT_PUBLIC_APP_URL');

  if (missing.length > 0) {
    return {
      ok: false,
      missing,
      error: `Google Sign-In is not configured on the server. Missing environment variable(s): ${missing.join(', ')}.`,
    };
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL.trim().replace(/\/+$/, '');
  return {
    ok: true,
    clientId: process.env.GOOGLE_CLIENT_ID.trim(),
    clientSecret: process.env.GOOGLE_CLIENT_SECRET.trim(),
    appUrl,
    redirectUri: `${appUrl}/api/auth/google/callback`,
  };
}

export function generateState() {
  return crypto.randomBytes(24).toString('base64url');
}

export function generatePkceVerifier() {
  return crypto.randomBytes(32).toString('base64url');
}

export function createPkceChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

export function safeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getOAuthTempCookieOptions(maxAgeSec = 600) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSec,
  };
}

/**
 * Fixed internal redirect paths only (prevents open redirects).
 * Customers -> '/', Cashiers -> '/dashboard/pos', other staff -> '/dashboard'
 */
export function getPostGoogleRedirectPath(roleName) {
  const normalized = String(roleName || '').trim().toLowerCase();
  if (normalized === ROLES.CASHIER.toLowerCase()) return '/dashboard/pos';
  if (
    normalized === ROLES.ADMIN.toLowerCase() ||
    normalized === ROLES.MANAGER.toLowerCase() ||
    normalized === ROLES.SUPERVISOR.toLowerCase()
  ) {
    return '/dashboard';
  }
  return '/';
}
