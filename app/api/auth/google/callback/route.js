import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { sql, withTransaction } from '@/lib/db';
import { hashPassword, setAuthCookie, signSessionToken } from '@/lib/auth';
import { isStaffRole } from '@/lib/permissions';
import {
  getGoogleOAuthConfig,
  getOAuthTempCookieOptions,
  getPostGoogleRedirectPath,
  GOOGLE_STATE_COOKIE,
  GOOGLE_TOKEN_ENDPOINT,
  GOOGLE_USERINFO_ENDPOINT,
  GOOGLE_VERIFIER_COOKIE,
  safeEqualString,
} from '@/lib/google';

export const runtime = 'nodejs';

function clearTempCookies(response) {
  const expiredOpts = getOAuthTempCookieOptions(0);
  response.cookies.set(GOOGLE_STATE_COOKIE, '', expiredOpts);
  response.cookies.set(GOOGLE_VERIFIER_COOKIE, '', expiredOpts);
  return response;
}

function redirectToLogin(request, errorCode) {
  const url = new URL('/login', request.url);
  url.searchParams.set('error', errorCode);
  return clearTempCookies(NextResponse.redirect(url));
}

export async function GET(request) {
  const config = getGoogleOAuthConfig();
  if (!config.ok) {
    return redirectToLogin(request, 'google_not_configured');
  }

  const { searchParams } = new URL(request.url);
  const oauthError = searchParams.get('error');
  const code = searchParams.get('code');
  const returnedState = searchParams.get('state');

  const storedState = request.cookies.get(GOOGLE_STATE_COOKIE)?.value || '';
  const codeVerifier = request.cookies.get(GOOGLE_VERIFIER_COOKIE)?.value || '';

  if (oauthError) {
    return redirectToLogin(request, 'google_cancelled');
  }

  if (!code || !returnedState || !storedState || !codeVerifier) {
    return redirectToLogin(request, 'google_invalid_state');
  }

  if (!safeEqualString(returnedState, storedState)) {
    return redirectToLogin(request, 'google_invalid_state');
  }

  try {
    // 1. Exchange authorization code server-side with PKCE code_verifier
    const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
      }),
      cache: 'no-store',
    });

    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      console.error('Google token exchange failed:', tokenRes.status);
      return redirectToLogin(request, 'google_token_failed');
    }

    // 2. Fetch Google OpenID user profile
    const profileRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: 'no-store',
    });
    const profile = await profileRes.json().catch(() => ({}));
    if (!profileRes.ok || !profile.email) {
      return redirectToLogin(request, 'google_profile_failed');
    }

    // Reject if email_verified is not strictly true
    if (profile.email_verified !== true) {
      return redirectToLogin(request, 'google_email_unverified');
    }

    const email = String(profile.email).trim().toLowerCase().slice(0, 100);
    const fullName = String(profile.name || email.split('@')[0] || 'ONE-K Customer')
      .trim()
      .slice(0, 100);
    const googleSub = String(profile.sub || '').trim().slice(0, 100) || null;

    // Pre-hash a long random password in case we create a new user or secure an unverified legacy Customer
    const randomPasswordHash = await hashPassword(crypto.randomBytes(32).toString('base64url'));

    const outcome = await withTransaction(async (tx) => {
      const existingRes = await new sql.Request(tx)
        .input('Email', sql.NVarChar(100), email)
        .query(`
          SELECT
            u.UserID,
            u.FullName,
            u.Email,
            u.Phone,
            u.RoleID,
            r.RoleName,
            u.IsActive,
            ISNULL(us.EmailVerified, 0) AS EmailVerified,
            ISNULL(us.AuthProvider, N'password') AS AuthProvider,
            us.UserID AS HasSecurityRow
          FROM dbo.Users u WITH (UPDLOCK, ROWLOCK)
          INNER JOIN dbo.Roles r ON u.RoleID = r.RoleID
          LEFT JOIN dbo.UserSecurity us WITH (UPDLOCK, ROWLOCK) ON u.UserID = us.UserID
          WHERE LOWER(u.Email) = @Email
        `);

      const existing = existingRes.recordset[0];

      if (existing) {
        if (!existing.IsActive) {
          return { disabled: true };
        }

        let passwordDisabledNotice = false;

        // Staff accounts: DO NOT replace their password hash; just issue normal login cookie
        if (!isStaffRole(existing.RoleName)) {
          // Older unverified Customer account: replace password hash with a random one and mark verified
          if (!existing.EmailVerified) {
            await new sql.Request(tx)
              .input('UserID', sql.Int, existing.UserID)
              .input('PasswordHash', sql.NVarChar(255), randomPasswordHash)
              .query('UPDATE dbo.Users SET PasswordHash = @PasswordHash WHERE UserID = @UserID');

            if (existing.HasSecurityRow) {
              await new sql.Request(tx)
                .input('UserID', sql.Int, existing.UserID)
                .input('GoogleSub', sql.NVarChar(100), googleSub)
                .query(`
                  UPDATE dbo.UserSecurity
                  SET EmailVerified = 1,
                      AuthProvider = N'google',
                      GoogleSub = COALESCE(@GoogleSub, GoogleSub),
                      MustChangePassword = 0,
                      UpdatedAt = GETDATE()
                  WHERE UserID = @UserID
                `);
            } else {
              await new sql.Request(tx)
                .input('UserID', sql.Int, existing.UserID)
                .input('GoogleSub', sql.NVarChar(100), googleSub)
                .query(`
                  INSERT INTO dbo.UserSecurity (UserID, MustChangePassword, EmailVerified, AuthProvider, GoogleSub)
                  VALUES (@UserID, 0, 1, N'google', @GoogleSub)
                `);
            }
            passwordDisabledNotice = true;
          }
        }

        return {
          disabled: false,
          passwordDisabledNotice,
          user: {
            UserID: existing.UserID,
            FullName: existing.FullName,
            Email: existing.Email,
            RoleID: existing.RoleID,
            RoleName: existing.RoleName,
          },
        };
      }

      // New user -> look up Customer RoleID by name, IsActive = 1
      const roleRes = await new sql.Request(tx)
        .input('RoleName', sql.NVarChar(50), 'Customer')
        .query('SELECT RoleID, RoleName FROM dbo.Roles WHERE RoleName = @RoleName');

      const customerRole = roleRes.recordset[0];
      if (!customerRole) {
        throw new Error('Customer role is missing in Roles table.');
      }

      const insRes = await new sql.Request(tx)
        .input('FullName', sql.NVarChar(100), fullName)
        .input('Email', sql.NVarChar(100), email)
        .input('PasswordHash', sql.NVarChar(255), randomPasswordHash)
        .input('RoleID', sql.Int, customerRole.RoleID)
        .query(`
          INSERT INTO dbo.Users (FullName, Email, PasswordHash, Phone, RoleID, IsActive)
          OUTPUT INSERTED.UserID, INSERTED.FullName, INSERTED.Email, INSERTED.RoleID
          VALUES (@FullName, @Email, @PasswordHash, NULL, @RoleID, 1)
        `);

      const created = insRes.recordset[0];

      await new sql.Request(tx)
        .input('UserID', sql.Int, created.UserID)
        .input('GoogleSub', sql.NVarChar(100), googleSub)
        .query(`
          INSERT INTO dbo.UserSecurity (UserID, MustChangePassword, EmailVerified, AuthProvider, GoogleSub)
          VALUES (@UserID, 0, 1, N'google', @GoogleSub)
        `);

      return {
        disabled: false,
        passwordDisabledNotice: false,
        user: {
          UserID: created.UserID,
          FullName: created.FullName,
          Email: created.Email,
          RoleID: created.RoleID,
          RoleName: customerRole.RoleName,
        },
      };
    });

    if (outcome.disabled) {
      return redirectToLogin(request, 'account_disabled');
    }

    const token = signSessionToken(outcome.user);
    const targetPath = getPostGoogleRedirectPath(outcome.user.RoleName);
    const redirectUrl = new URL(targetPath, request.url);
    if (outcome.passwordDisabledNotice) {
      redirectUrl.searchParams.set('notice', 'google_pw_disabled');
    }

    const res = NextResponse.redirect(redirectUrl);
    clearTempCookies(res);
    setAuthCookie(res, token);
    return res;
  } catch (err) {
    console.error('Google callback error:', err.message);
    return redirectToLogin(request, 'google_failed');
  }
}
