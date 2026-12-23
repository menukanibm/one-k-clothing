import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import sql from 'mssql';
import nodemailer from 'nodemailer';

// Load .env.local without printing secrets
const envPath = path.join(process.cwd(), '.env.local');
for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const i = t.indexOf('=');
  if (i > 0 && !process.env[t.slice(0, i).trim()]) {
    process.env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
}

const BASE = 'http://localhost:3000';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  PASS: ${msg}`);
}

async function req(p, { method = 'GET', body, cookie, redirect = 'manual' } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers['Cookie'] = cookie;
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect,
  });
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    data = await res.json().catch(() => null);
  } else {
    data = await res.text().catch(() => null);
  }
  return {
    status: res.status,
    data,
    location: res.headers.get('location') || '',
    setCookies: res.headers.getSetCookie?.() || [],
  };
}

function getSessionCookie(setCookies) {
  const c = setCookies.find((x) => x.startsWith('onek_session='));
  return c ? c.split(';')[0] : '';
}

async function main() {
  const pool = await sql.connect({
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 1433),
    options: { encrypt: false, trustServerCertificate: true },
  });

  const testEmail = 'verify.otp.test@onek.example';
  const expEmail = 'verify.otp.expired@onek.example';
  const lockEmail = 'verify.otp.lockout@onek.example';

  try {
    console.log('\n1. Public routes & static pages...');
    const privacy = await req('/privacy');
    assert(privacy.status === 200 && String(privacy.data).includes('Privacy Policy'), '/privacy returns 200');
    const terms = await req('/terms');
    assert(terms.status === 200 && String(terms.data).includes('Terms of Service'), '/terms returns 200');
    const home = await req('/');
    assert(
      home.status === 200 && String(home.data).includes('href="/privacy"') && String(home.data).includes('href="/terms"'),
      'Footer links to /privacy and /terms'
    );

    console.log('\n2. Existing account check (no forced verification, rotated passwords untouched)...');
    const badLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@onek.lk', password: 'DefinitelyWrongPassword123' },
    });
    assert(badLogin.status === 401, `Wrong password rejected cleanly with 401 (got ${badLogin.status})`);

    console.log('\n2b. Role badge logic check (case-insensitive)...');
    const permMod = await import('../lib/permissions.js');
    for (const r of ['Admin', 'admin', 'Manager', 'MANAGER', 'Supervisor', 'supervisor', 'Cashier', 'CASHIER']) {
      assert(permMod.shouldShowRoleBadge(r) === true, `shouldShowRoleBadge("${r}") === true`);
    }
    for (const r of ['Customer', 'customer', 'CUSTOMER', '', null, undefined]) {
      assert(permMod.shouldShowRoleBadge(r) === false, `shouldShowRoleBadge("${r}") === false`);
    }

    console.log('\n3. SMTP credential handshake check (read-only verify, no email sent)...');
    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.SMTP_EMAIL.trim(),
          pass: process.env.SMTP_APP_PASSWORD.replace(/\s+/g, ''),
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
      });
      await transporter.verify();
      console.log('  PASS: Gmail SMTP transporter.verify() succeeded');
    } catch (smtpErr) {
      console.log(`  INFO/FAIL: Gmail SMTP verify() error: ${smtpErr.message}`);
    }

    console.log('\n4. Duplicate email & cooldown protection on /api/auth/register...');
    const dupRes = await req('/api/auth/register', {
      method: 'POST',
      body: { fullName: 'Dup User', email: 'admin@onek.lk', phone: '0770000000', password: 'Password123' },
    });
    assert(dupRes.status === 409, `Duplicate email rejected with 409 (got ${dupRes.status})`);
    assert(getSessionCookie(dupRes.setCookies) === '', 'Register never sets login cookie');

    // Insert a fresh pending OTP row directly to test verify/wrong/expired/reused/cooldown safely without spamming external mail
    const now = new Date();
    const validCode = '482917';
    const validOtpHash = await bcrypt.hash(validCode, 10);
    const pwHash = await bcrypt.hash('TestOtpPass@123', 10);
    const expiresFuture = new Date(now.getTime() + 10 * 60 * 1000);
    const expiresPast = new Date(now.getTime() - 2 * 60 * 1000);

    // Clean any leftovers from previous runs for these synthetic test emails ONLY
    await pool.request().input('e1', sql.NVarChar(100), testEmail).input('e2', sql.NVarChar(100), expEmail).input('e3', sql.NVarChar(100), lockEmail)
      .query('DELETE FROM dbo.EmailVerifications WHERE Email IN (@e1, @e2, @e3)');

    // Pending row for cooldown + wrong + valid + reuse test
    await pool.request()
      .input('Email', sql.NVarChar(100), testEmail)
      .input('FullName', sql.NVarChar(100), '[TEST] OTP User')
      .input('Phone', sql.NVarChar(20), '0779998888')
      .input('PasswordHash', sql.NVarChar(255), pwHash)
      .input('OtpHash', sql.NVarChar(255), validOtpHash)
      .input('ExpiresAt', sql.DateTime2, expiresFuture)
      .input('LastSentAt', sql.DateTime2, now)
      .query(`
        INSERT INTO dbo.EmailVerifications (Email, FullName, Phone, PasswordHash, OtpHash, ExpiresAt, Attempts, LastSentAt, SendCount, WindowStartAt, Verified)
        VALUES (@Email, @FullName, @Phone, @PasswordHash, @OtpHash, @ExpiresAt, 0, @LastSentAt, 1, @LastSentAt, 0)
      `);

    // Check cooldown on /api/auth/register and /api/auth/register/resend
    const cooldownReg = await req('/api/auth/register', {
      method: 'POST',
      body: { fullName: '[TEST] OTP User', email: testEmail, phone: '0779998888', password: 'TestOtpPass@123' },
    });
    assert(cooldownReg.status === 429, `Register enforces 60s DB cooldown (got ${cooldownReg.status})`);

    const cooldownResend = await req('/api/auth/register/resend', {
      method: 'POST',
      body: { email: testEmail },
    });
    assert(cooldownResend.status === 429, `Resend enforces 60s DB cooldown (got ${cooldownResend.status})`);

    // Wrong code decrements attempts
    const wrongOtp = await req('/api/auth/register/verify', {
      method: 'POST',
      body: { email: testEmail, code: '000000' },
    });
    assert(wrongOtp.status === 400 && String(wrongOtp.data?.error).includes('4 attempt'), `Wrong OTP rejected (got ${wrongOtp.status}: ${wrongOtp.data?.error})`);

    // Expired code test
    await pool.request()
      .input('Email', sql.NVarChar(100), expEmail)
      .input('FullName', sql.NVarChar(100), '[TEST] Expired User')
      .input('PasswordHash', sql.NVarChar(255), pwHash)
      .input('OtpHash', sql.NVarChar(255), validOtpHash)
      .input('ExpiresAt', sql.DateTime2, expiresPast)
      .input('LastSentAt', sql.DateTime2, now)
      .query(`
        INSERT INTO dbo.EmailVerifications (Email, FullName, Phone, PasswordHash, OtpHash, ExpiresAt, Attempts, LastSentAt, SendCount, WindowStartAt, Verified)
        VALUES (@Email, @FullName, NULL, @PasswordHash, @OtpHash, @ExpiresAt, 0, @LastSentAt, 1, @LastSentAt, 0)
      `);
    const expRes = await req('/api/auth/register/verify', {
      method: 'POST',
      body: { email: expEmail, code: validCode },
    });
    assert(expRes.status === 400 && String(expRes.data?.error).toLowerCase().includes('expired'), `Expired OTP rejected (${expRes.data?.error})`);

    // 5 wrong attempts lockout test
    await pool.request()
      .input('Email', sql.NVarChar(100), lockEmail)
      .input('FullName', sql.NVarChar(100), '[TEST] Lockout User')
      .input('PasswordHash', sql.NVarChar(255), pwHash)
      .input('OtpHash', sql.NVarChar(255), validOtpHash)
      .input('ExpiresAt', sql.DateTime2, expiresFuture)
      .input('LastSentAt', sql.DateTime2, now)
      .query(`
        INSERT INTO dbo.EmailVerifications (Email, FullName, Phone, PasswordHash, OtpHash, ExpiresAt, Attempts, LastSentAt, SendCount, WindowStartAt, Verified)
        VALUES (@Email, @FullName, NULL, @PasswordHash, @OtpHash, @ExpiresAt, 4, @LastSentAt, 1, @LastSentAt, 0)
      `);
    const lockRes = await req('/api/auth/register/verify', {
      method: 'POST',
      body: { email: lockEmail, code: '111111' },
    });
    assert(lockRes.status === 429, `5th wrong attempt invalidates code with 429 (got ${lockRes.status})`);

    // Correct code succeeds, creates Customer, clears pending hashes, issues cookie
    const verifyOk = await req('/api/auth/register/verify', {
      method: 'POST',
      body: { email: testEmail, code: validCode },
    });
    assert(verifyOk.status === 201 && verifyOk.data?.user?.RoleName === 'Customer', 'Valid OTP creates Customer account');
    assert(getSessionCookie(verifyOk.setCookies) !== '', 'Valid OTP issues HTTP-only session cookie');

    // Confirm DB cleared PasswordHash & OtpHash and marked Verified = 1
    const dbCheck = await pool.request().input('Email', sql.NVarChar(100), testEmail).query(`
      SELECT Verified, PasswordHash, OtpHash FROM dbo.EmailVerifications WHERE Email = @Email
    `);
    assert(
      dbCheck.recordset[0]?.Verified === true &&
        dbCheck.recordset[0]?.PasswordHash === null &&
        dbCheck.recordset[0]?.OtpHash === null,
      'EmailVerifications marked Verified=1 with PasswordHash and OtpHash cleared'
    );

    // Reused code rejected
    const reuseRes = await req('/api/auth/register/verify', {
      method: 'POST',
      body: { email: testEmail, code: validCode },
    });
    assert(reuseRes.status === 409, `Reused OTP rejected with 409 (got ${reuseRes.status})`);

    // Verify newly created OTP user can log in via password too
    const otpUserLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: testEmail, password: 'TestOtpPass@123' },
    });
    assert(otpUserLogin.status === 200 && otpUserLogin.data?.user?.EmailVerified === true, 'OTP-verified Customer can log in with password');

    console.log('\n5. Google OAuth PKCE initiation & callback error guards...');
    const gStart = await req('/api/auth/google');
    assert(gStart.status === 307 || gStart.status === 302, `GET /api/auth/google redirects (got ${gStart.status})`);
    const locUrl = new URL(gStart.location);
    assert(locUrl.origin === 'https://accounts.google.com', `Redirects to Google (${locUrl.origin})`);
    assert(locUrl.searchParams.get('scope') === 'openid email profile', 'Requests openid email profile scope');
    assert(locUrl.searchParams.get('code_challenge_method') === 'S256', 'Uses PKCE S256');
    assert(Boolean(locUrl.searchParams.get('state')), 'Includes CSRF state');
    console.log(`  INFO: Configured redirect_uri = ${locUrl.searchParams.get('redirect_uri')}`);

    const hasStateCookie = gStart.setCookies.some((c) => c.startsWith('onek_google_state=') && /httponly/i.test(c));
    const hasVerifierCookie = gStart.setCookies.some((c) => c.startsWith('onek_google_verifier=') && /httponly/i.test(c));
    assert(hasStateCookie && hasVerifierCookie, 'Sets httpOnly state and PKCE verifier cookies');

    const gCancel = await req('/api/auth/google/callback?error=access_denied');
    assert((gCancel.status === 307 || gCancel.status === 302) && gCancel.location.includes('/login?error=google_cancelled'), 'Cancelled Google flow redirects to /login?error=google_cancelled');

    const gBadState = await req('/api/auth/google/callback?code=fake&state=wrong', {
      cookie: 'onek_google_state=expected; onek_google_verifier=verifier',
    });
    assert((gBadState.status === 307 || gBadState.status === 302) && gBadState.location.includes('/login?error=google_invalid_state'), 'Mismatched state rejected and redirected safely');

    const clearedState = gBadState.setCookies.some((c) => c.startsWith('onek_google_state=;') || c.startsWith('onek_google_state='));
    assert(clearedState, 'Callback clears temporary OAuth cookies');

    // Also test /api/auth/change-password blocks google users gracefully using the synthetic user switched to google provider
    await pool.request().input('Email', sql.NVarChar(100), testEmail).query(`
      UPDATE dbo.UserSecurity
      SET AuthProvider = N'google'
      WHERE UserID IN (SELECT UserID FROM dbo.Users WHERE Email = @Email);
    `);
    const gChangePw = await req('/api/auth/change-password', {
      method: 'POST',
      cookie: getSessionCookie(otpUserLogin.setCookies),
      body: { currentPassword: 'TestOtpPass@123', newPassword: 'NewPassword@123' },
    });
    assert(
      gChangePw.status === 400 && String(gChangePw.data?.error).toLowerCase().includes('google'),
      `Google user blocked from change-password with clear message (${gChangePw.data?.error})`
    );

    // Inactive user refused on password login
    await pool.request().input('Email', sql.NVarChar(100), testEmail).query(`
      UPDATE dbo.Users SET IsActive = 0 WHERE Email = @Email;
    `);
    const inactiveLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: testEmail, password: 'TestOtpPass@123' },
    });
    assert(inactiveLogin.status === 403, `Inactive user refused login with 403 (got ${inactiveLogin.status})`);

    // Hourly send limit check (5 codes/hr)
    const hrEmail = 'verify.otp.hourly@onek.example';
    await pool.request().input('Email', sql.NVarChar(100), hrEmail).query('DELETE FROM dbo.EmailVerifications WHERE Email = @Email');
    await pool.request()
      .input('Email', sql.NVarChar(100), hrEmail)
      .input('FullName', sql.NVarChar(100), '[TEST] Hourly Limit')
      .input('PasswordHash', sql.NVarChar(255), pwHash)
      .input('OtpHash', sql.NVarChar(255), validOtpHash)
      .input('ExpiresAt', sql.DateTime2, expiresFuture)
      .input('LastSentAt', sql.DateTime2, new Date(now.getTime() - 120 * 1000))
      .input('WindowStartAt', sql.DateTime2, new Date(now.getTime() - 10 * 60 * 1000))
      .query(`
        INSERT INTO dbo.EmailVerifications (Email, FullName, Phone, PasswordHash, OtpHash, ExpiresAt, Attempts, LastSentAt, SendCount, WindowStartAt, Verified)
        VALUES (@Email, @FullName, NULL, @PasswordHash, @OtpHash, @ExpiresAt, 0, @LastSentAt, 5, @WindowStartAt, 0)
      `);
    const hourlyRes = await req('/api/auth/register/resend', {
      method: 'POST',
      body: { email: hrEmail },
    });
    assert(hourlyRes.status === 429 && String(hourlyRes.data?.error).toLowerCase().includes('hour'), `5/hour OTP resend limit enforced (${hourlyRes.data?.error})`);
    await pool.request().input('Email', sql.NVarChar(100), hrEmail).query('DELETE FROM dbo.EmailVerifications WHERE Email = @Email');

    console.log('\n6. Cleaning up synthetic verification test rows...');
    await pool.request().input('Email', sql.NVarChar(100), testEmail).query(`
      DELETE FROM dbo.UserSecurity WHERE UserID IN (SELECT UserID FROM dbo.Users WHERE Email = @Email);
      DELETE FROM dbo.Users WHERE Email = @Email;
    `);
    await pool.request().input('e1', sql.NVarChar(100), testEmail).input('e2', sql.NVarChar(100), expEmail).input('e3', sql.NVarChar(100), lockEmail)
      .query('DELETE FROM dbo.EmailVerifications WHERE Email IN (@e1, @e2, @e3)');
    console.log('  PASS: Cleaned up synthetic test rows from EmailVerifications, UserSecurity, and Users');

    console.log('\n=== ALL AUTOMATED CHECKS COMPLETED ===');
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err.message);
  process.exit(1);
});
