import { NextResponse } from 'next/server';
import {
  createPkceChallenge,
  generatePkceVerifier,
  generateState,
  getGoogleOAuthConfig,
  getOAuthTempCookieOptions,
  GOOGLE_AUTH_ENDPOINT,
  GOOGLE_STATE_COOKIE,
  GOOGLE_VERIFIER_COOKIE,
} from '@/lib/google';

export const runtime = 'nodejs';

export async function GET() {
  const config = getGoogleOAuthConfig();
  if (!config.ok) {
    return NextResponse.json({ error: config.error }, { status: 503 });
  }

  const state = generateState();
  const verifier = generatePkceVerifier();
  const challenge = createPkceChallenge(verifier);

  const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authUrl.searchParams.set('client_id', config.clientId);
  authUrl.searchParams.set('redirect_uri', config.redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  const res = NextResponse.redirect(authUrl.toString());
  const cookieOpts = getOAuthTempCookieOptions(600);
  res.cookies.set(GOOGLE_STATE_COOKIE, state, cookieOpts);
  res.cookies.set(GOOGLE_VERIFIER_COOKIE, verifier, cookieOpts);
  return res;
}
