import { NextResponse } from 'next/server';
import { getPool, sql } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { isValidEmail, jsonError, mapSqlError } from '@/lib/http';
import { getClientIp } from '@/lib/rateLimit';
import {
  consumeDbRateLimit,
  generateOtpCode,
  hashOtpCode,
  IP_MAX_REGISTER_REQUESTS,
  maskEmail,
  normalizeEmail,
  OTP_EXPIRY_MINUTES,
  OTP_MAX_SENDS_PER_HOUR,
  OTP_RESEND_COOLDOWN_SEC,
} from '@/lib/otp';
import { sendOtpEmail } from '@/lib/email';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = await consumeDbRateLimit(`register_ip:${ip}`, IP_MAX_REGISTER_REQUESTS);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many registration requests from this network. Please try again in ${Math.ceil(
            ipLimit.retryAfterSec / 60
          )} minute(s).`,
          retryAfterSec: ipLimit.retryAfterSec,
        },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } }
      );
    }

    const body = await request.json().catch(() => ({}));
    const fullName = String(body.fullName || '').trim();
    const email = normalizeEmail(body.email);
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

    const pool = await getPool();

    // Reject emails already registered in Users (no account creation without verification)
    const existingUser = await pool
      .request()
      .input('Email', sql.NVarChar(100), email)
      .query('SELECT UserID FROM dbo.Users WHERE LOWER(Email) = @Email');

    if (existingUser.recordset.length > 0) {
      return jsonError('An account with this email already exists. Please sign in instead.', 409);
    }

    // Check existing pending verification for cooldown / hourly limit
    const now = new Date();
    const existingPendingRes = await pool
      .request()
      .input('Email', sql.NVarChar(100), email)
      .query(`
        SELECT VerificationID, Verified, LastSentAt, SendCount, WindowStartAt
        FROM dbo.EmailVerifications
        WHERE LOWER(Email) = @Email
      `);

    const existingPending = existingPendingRes.recordset[0] || null;
    let nextSendCount = 1;
    let nextWindowStart = now;

    if (existingPending && !existingPending.Verified) {
      const lastSentMs = new Date(existingPending.LastSentAt).getTime();
      const elapsedSinceLastSec = Math.floor((now.getTime() - lastSentMs) / 1000);
      if (elapsedSinceLastSec < OTP_RESEND_COOLDOWN_SEC) {
        const waitSec = OTP_RESEND_COOLDOWN_SEC - elapsedSinceLastSec;
        return NextResponse.json(
          {
            error: `Please wait ${waitSec} second(s) before requesting another verification code.`,
            retryAfterSec: waitSec,
          },
          { status: 429, headers: { 'Retry-After': String(waitSec) } }
        );
      }

      const windowStartMs = new Date(existingPending.WindowStartAt).getTime();
      const windowAgeSec = Math.floor((now.getTime() - windowStartMs) / 1000);
      if (windowAgeSec < 3600) {
        if (Number(existingPending.SendCount) >= OTP_MAX_SENDS_PER_HOUR) {
          const waitSec = Math.max(1, 3600 - windowAgeSec);
          return NextResponse.json(
            {
              error: `Maximum ${OTP_MAX_SENDS_PER_HOUR} verification codes per hour reached for this email. Please try again in ${Math.ceil(
                waitSec / 60
              )} minute(s).`,
              retryAfterSec: waitSec,
            },
            { status: 429, headers: { 'Retry-After': String(waitSec) } }
          );
        }
        nextSendCount = Number(existingPending.SendCount) + 1;
        nextWindowStart = new Date(existingPending.WindowStartAt);
      }
    }

    const passwordHash = await hashPassword(password);
    const otpCode = generateOtpCode();
    const otpHash = await hashOtpCode(otpCode);
    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);

    // Save pending record (NEVER create Users row or login cookie here)
    if (existingPending) {
      await pool
        .request()
        .input('VerificationID', sql.Int, existingPending.VerificationID)
        .input('Email', sql.NVarChar(100), email)
        .input('FullName', sql.NVarChar(100), fullName)
        .input('Phone', sql.NVarChar(20), phone || null)
        .input('PasswordHash', sql.NVarChar(255), passwordHash)
        .input('OtpHash', sql.NVarChar(255), otpHash)
        .input('ExpiresAt', sql.DateTime2, expiresAt)
        .input('LastSentAt', sql.DateTime2, now)
        .input('SendCount', sql.Int, nextSendCount)
        .input('WindowStartAt', sql.DateTime2, nextWindowStart)
        .query(`
          UPDATE dbo.EmailVerifications
          SET Email = @Email,
              FullName = @FullName,
              Phone = @Phone,
              PasswordHash = @PasswordHash,
              OtpHash = @OtpHash,
              ExpiresAt = @ExpiresAt,
              Attempts = 0,
              LastSentAt = @LastSentAt,
              SendCount = @SendCount,
              WindowStartAt = @WindowStartAt,
              Verified = 0
          WHERE VerificationID = @VerificationID
        `);
    } else {
      await pool
        .request()
        .input('Email', sql.NVarChar(100), email)
        .input('FullName', sql.NVarChar(100), fullName)
        .input('Phone', sql.NVarChar(20), phone || null)
        .input('PasswordHash', sql.NVarChar(255), passwordHash)
        .input('OtpHash', sql.NVarChar(255), otpHash)
        .input('ExpiresAt', sql.DateTime2, expiresAt)
        .input('LastSentAt', sql.DateTime2, now)
        .input('SendCount', sql.Int, nextSendCount)
        .input('WindowStartAt', sql.DateTime2, nextWindowStart)
        .query(`
          INSERT INTO dbo.EmailVerifications
            (Email, FullName, Phone, PasswordHash, OtpHash, ExpiresAt, Attempts, LastSentAt, SendCount, WindowStartAt, Verified)
          VALUES
            (@Email, @FullName, @Phone, @PasswordHash, @OtpHash, @ExpiresAt, 0, @LastSentAt, @SendCount, @WindowStartAt, 0)
        `);
    }

    // Always await SMTP send; if it fails, allow immediate retry by relaxing cooldown
    try {
      await sendOtpEmail({
        to: email,
        fullName,
        otpCode,
        expiryMinutes: OTP_EXPIRY_MINUTES,
      });
    } catch (mailErr) {
      console.error('OTP email send error:', mailErr.message);
      await pool
        .request()
        .input('Email', sql.NVarChar(100), email)
        .input('AllowRetryAt', sql.DateTime2, new Date(now.getTime() - (OTP_RESEND_COOLDOWN_SEC + 5) * 1000))
        .query(`
          UPDATE dbo.EmailVerifications
          SET LastSentAt = @AllowRetryAt,
              SendCount = CASE WHEN SendCount > 0 THEN SendCount - 1 ELSE 0 END,
              OtpHash = NULL
          WHERE LOWER(Email) = @Email AND Verified = 0
        `);

      const status = mailErr.statusCode || 502;
      const msg =
        mailErr.statusCode === 503
          ? mailErr.message
          : 'We could not send the verification email right now. Please check your email address and try again.';
      return jsonError(msg, status);
    }

    return NextResponse.json(
      {
        requiresVerification: true,
        email,
        maskedEmail: maskEmail(email),
        expiresInMinutes: OTP_EXPIRY_MINUTES,
        resendCooldownSec: OTP_RESEND_COOLDOWN_SEC,
        message: 'We sent a 6-digit verification code to your email.',
      },
      { status: 202 }
    );
  } catch (err) {
    console.error('Register error:', err.message);
    const mapped = mapSqlError(err, 'Unable to start registration right now.');
    return jsonError(mapped.message, mapped.status);
  }
}
