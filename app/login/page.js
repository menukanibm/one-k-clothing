'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { isStaffRole } from '@/lib/permissions';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';

const OAUTH_ERROR_MESSAGES = {
  google_cancelled: 'Google sign-in was cancelled. You can try again or sign in with your email and password.',
  google_invalid_state: 'Your Google sign-in session expired or could not be verified. Please try again.',
  google_token_failed: 'Could not complete sign-in with Google. Please try again.',
  google_profile_failed: 'Could not retrieve your Google profile. Please try again.',
  google_email_unverified: 'Your Google account email is not verified by Google. Please use a verified account.',
  google_not_configured: 'Google Sign-In is not configured on the server yet. Please contact the administrator.',
  account_disabled: 'This account has been deactivated. Please contact the store administrator.',
  google_failed: 'Something went wrong during Google sign-in. Please try again.',
};

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setUser } = useAuth();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const errCode = searchParams.get('error');
    if (errCode && OAUTH_ERROR_MESSAGES[errCode]) {
      setError(OAUTH_ERROR_MESSAGES[errCode]);
    }
  }, [searchParams]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Sign in failed.');
        return;
      }

      setUser(data.user);
      toast.success(`Welcome back, ${data.user.FullName.split(' ')[0]}!`);

      if (data.user.MustChangePassword) {
        router.push('/profile?forcePasswordChange=1');
        router.refresh();
        return;
      }

      const nextUrl = searchParams.get('next');
      if (nextUrl && nextUrl.startsWith('/') && !nextUrl.startsWith('//')) {
        router.push(nextUrl);
      } else if (isStaffRole(data.user.RoleName)) {
        router.push('/dashboard');
      } else {
        router.push('/shop');
      }
      router.refresh();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bone px-4 py-12">
      <Link href="/" className="mb-8 text-center">
        <span className="font-serif text-4xl font-bold tracking-[0.2em] text-obsidian">
          ONE-K
        </span>
        <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.28em] text-ink-muted">
          K One Clothing · Kurunegala
        </span>
      </Link>

      <div className="w-full max-w-md rounded-2xl border border-linen bg-white p-6 shadow-sm sm:p-8">
        <h1 className="font-serif text-3xl font-semibold text-obsidian">Sign In</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Access your ONE-K account, orders, or staff workspace.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <div className="mt-6">
          <GoogleSignInButton label="Continue with Google" disabled={submitting} />
        </div>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-linen" />
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            or sign in with email
          </span>
          <div className="h-px flex-1 bg-linen" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-semibold uppercase tracking-wider text-obsidian">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm text-obsidian focus:border-obsidian focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-semibold uppercase tracking-wider text-obsidian">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="password"
                type={showPw ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 pr-10 text-sm text-obsidian focus:border-obsidian focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-obsidian"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-obsidian px-4 py-3 text-sm font-semibold text-bone transition-colors hover:bg-charcoal disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                Sign In
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-muted">
          New to ONE-K?{' '}
          <Link href="/register" className="font-semibold text-accent hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bone" />}>
      <LoginForm />
    </Suspense>
  );
}
