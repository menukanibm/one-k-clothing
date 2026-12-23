import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getPool, sql } from '@/lib/db';

export const OTP_EXPIRY_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SEC = 60;
export const OTP_MAX_SENDS_PER_HOUR = 5;

export const IP_RATE_WINDOW_SEC = 15 * 60; // 15 minutes
export const IP_MAX_REGISTER_REQUESTS = 15;
export const IP_MAX_RESEND_REQUESTS = 15;

export function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

export async function hashOtpCode(code) {
  return bcrypt.hash(String(code), 10);
}

export async function verifyOtpCode(code, hash) {
  if (!code || !hash) return false;
  return bcrypt.compare(String(code), String(hash));
}

export function maskEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const [local, domain] = clean.split('@');
  if (!local || !domain) return clean;
  if (local.length <= 2) {
    return `${local[0] || '*'}*@${domain}`;
  }
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(6, Math.max(2, local.length - 2)))}${local.slice(-1)}@${domain}`;
}

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/**
 * DB-backed per-IP rate limiter (works safely across serverless/Vercel instances).
 */
export async function consumeDbRateLimit(rateKey, maxRequests, windowSeconds = IP_RATE_WINDOW_SEC) {
  const pool = await getPool();
  const now = new Date();
  const safeKey = String(rateKey).slice(0, 160);

  const res = await pool
    .request()
    .input('RateKey', sql.NVarChar(160), safeKey)
    .input('Now', sql.DateTime2, now)
    .input('WindowSec', sql.Int, windowSeconds)
    .query(`
      DECLARE @ExistingCount INT, @WindowStart DATETIME2;
      SELECT @ExistingCount = AttemptCount, @WindowStart = WindowStartAt
      FROM dbo.AuthRateLimits WITH (UPDLOCK, HOLDLOCK)
      WHERE RateKey = @RateKey;

      IF @ExistingCount IS NULL
      BEGIN
        INSERT INTO dbo.AuthRateLimits (RateKey, AttemptCount, WindowStartAt, UpdatedAt)
        VALUES (@RateKey, 1, @Now, @Now);
        SELECT 1 AS AttemptCount, @Now AS WindowStartAt;
      END
      ELSE IF DATEDIFF(SECOND, @WindowStart, @Now) >= @WindowSec
      BEGIN
        UPDATE dbo.AuthRateLimits
        SET AttemptCount = 1, WindowStartAt = @Now, UpdatedAt = @Now
        WHERE RateKey = @RateKey;
        SELECT 1 AS AttemptCount, @Now AS WindowStartAt;
      END
      ELSE
      BEGIN
        UPDATE dbo.AuthRateLimits
        SET AttemptCount = AttemptCount + 1, UpdatedAt = @Now
        WHERE RateKey = @RateKey;
        SELECT (@ExistingCount + 1) AS AttemptCount, @WindowStart AS WindowStartAt;
      END
    `);

  const row = res.recordset[0];
  const count = Number(row?.AttemptCount || 1);
  const windowStart = row?.WindowStartAt ? new Date(row.WindowStartAt) : now;
  const elapsedSec = Math.max(0, Math.floor((now.getTime() - windowStart.getTime()) / 1000));
  const retryAfterSec = Math.max(1, windowSeconds - elapsedSec);

  return {
    allowed: count <= maxRequests,
    count,
    remaining: Math.max(0, maxRequests - count),
    retryAfterSec,
  };
}
