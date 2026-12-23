import { NextResponse } from 'next/server';
import { getPool, sql } from '@/lib/db';
import { isValidEmail, jsonError } from '@/lib/http';
import { getClientIp } from '@/lib/rateLimit';
import {
  consumeDbRateLimit,
  generateOtpCode,
  hashOtpCode,
  IP_MAX_RESEND_REQUESTS,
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
    const ipLimit = await consumeDbRateLimit(`resend_ip:${ip}`, IP_MAX_RESEND_REQUESTS);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many resend requests from this network. Please try again in ${Math.ceil(
            ipLimit.retryAfterSec / 60
          )} minute(s).`,
          retryAfterSec: ipLimit.retryAfterSec,
        },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } }
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body.email);

    if (!isValidEmail(email)) {
      return jsonError('Please enter a valid email address.', 400);
    }

    const pool = await getPool();

    // Ensure email is not already verified/registered
    const existingUser = await pool
      .request()
      .input('Email', sql.NVarChar(100), email)
      .query('SELECT UserID FROM dbo.Users WHERE LOWER(Email) = @Email');

    if (existingUser.recordset.length > 0) {
      return jsonError('This email is already registered. Please sign in.', 409);
    }

    const pendingRes = await pool
      .request()
      .input('Email', sql.NVarChar(100), email)
      .query(`
        SELECT VerificationID, FullName, PasswordHash, Verified, LastSentAt, SendCount, WindowStartAt
        FROM dbo.EmailVerifications
        WHERE LOWER(Email) = @Email
      `);

    const pending = pendingRes.recordset[0];
    if (!pending || pending.Verified || !pending.PasswordHash) {
      return jsonError('No active pending registration found for this email. Please start registration again.', 404);
    }

    const now = new Date();
    const lastSentMs = new Date(pending.LastSentAt).getTime();
    const elapsedSinceLastSec = Math.floor((now.getTime() - lastSentMs) / 1000);
    if (elapsedSinceLastSec < OTP_RESEND_COOLDOWN_SEC) {
      const waitSec = OTP_RESEND_COOLDOWN_SEC - elapsedSinceLastSec;
      return NextResponse.json(
        {
          error: `Please wait ${waitSec} second(s) before resending a new code.`,
          retryAfterSec: waitSec,
        },
        { status: 429, headers: { 'Retry-After': String(waitSec) } }
      );
    }

    const windowStartMs = new Date(pending.WindowStartAt).getTime();
    const windowAgeSec = Math.floor((now.getTime() - windowStartMs) / 1000);
    let nextSendCount = 1;
    let nextWindowStart = now;

    if (windowAgeSec < 3600) {
      if (Number(pending.SendCount) >= OTP_MAX_SENDS_PER_HOUR) {
        const waitSec = Math.max(1, 3600 - windowAgeSec);
        return NextResponse.json(
          {
            error: `Maximum ${OTP_MAX_SENDS_PER_HOUR} verification codes per hour reached. Please try again in ${Math.ceil(
              waitSec / 60
            )} minute(s).`,
            retryAfterSec: waitSec,
          },
          { status: 429, headers: { 'Retry-After': String(waitSec) } }
        );
      }
      nextSendCount = Number(pending.SendCount) + 1;
      nextWindowStart = new Date(pending.WindowStartAt);
    }

    const otpCode = generateOtpCode();
    const otpHash = await hashOtpCode(otpCode);
    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);

    // Replace OtpHash & reset Attempts so the old code is immediately invalid
    await pool
      .request()
      .input('VerificationID', sql.Int, pending.VerificationID)
      .input('OtpHash', sql.NVarChar(255), otpHash)
      .input('ExpiresAt', sql.DateTime2, expiresAt)
      .input('LastSentAt', sql.DateTime2, now)
      .input('SendCount', sql.Int, nextSendCount)
      .input('WindowStartAt', sql.DateTime2, nextWindowStart)
      .query(`
        UPDATE dbo.EmailVerifications
        SET OtpHash = @OtpHash,
            ExpiresAt = @ExpiresAt,
            Attempts = 0,
            LastSentAt = @LastSentAt,
            SendCount = @SendCount,
            WindowStartAt = @WindowStartAt
        WHERE VerificationID = @VerificationID AND Verified = 0
      `);

    try {
      await sendOtpEmail({
        to: email,
        fullName: pending.FullName,
        otpCode,
        expiryMinutes: OTP_EXPIRY_MINUTES,
      });
    } catch (mailErr) {
      console.error('OTP resend email error:', mailErr.message);
      await pool
        .request()
        .input('VerificationID', sql.Int, pending.VerificationID)
        .input('AllowRetryAt', sql.DateTime2, new Date(now.getTime() - (OTP_RESEND_COOLDOWN_SEC + 5) * 1000))
        .query(`
          UPDATE dbo.EmailVerifications
          SET LastSentAt = @AllowRetryAt,
              SendCount = CASE WHEN SendCount > 0 THEN SendCount - 1 ELSE 0 END,
              OtpHash = NULL
          WHERE VerificationID = @VerificationID AND Verified = 0
        `);

      const status = mailErr.statusCode || 502;
      const msg =
        mailErr.statusCode === 503
          ? mailErr.message
          : 'Could not resend the verification email. Please try again.';
      return jsonError(msg, status);
    }

    return NextResponse.json({
      ok: true,
      maskedEmail: maskEmail(email),
      expiresInMinutes: OTP_EXPIRY_MINUTES,
      resendCooldownSec: OTP_RESEND_COOLDOWN_SEC,
      message: 'A new 6-digit verification code has been sent.',
    });
  } catch (err) {
    console.error('Register resend error:', err.message);
    return jsonError('Unable to resend verification code right now.', 500);
  }
}
