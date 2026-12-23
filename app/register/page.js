'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, MailCheck, RotateCw } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';

const OTP_LENGTH = 6;

export default function RegisterPage() {
  const router = useRouter();
  const { setUser } = useAuth();
  const toast = useToast();

  // Registration step
  const [step, setStep] = useState('details'); // 'details' | 'otp'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // OTP step
  const [pendingEmail, setPendingEmail] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState(Array(OTP_LENGTH).fill(''));
  const [cooldownSec, setCooldownSec] = useState(0);
  const [resending, setResending] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');
  const digitRefs = useRef([]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  useEffect(() => {
    if (step === 'otp') {
      digitRefs.current[0]?.focus();
    }
  }, [step]);

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.retryAfterSec) {
          setCooldownSec(Number(data.retryAfterSec));
        }
        setError(data.error || 'Could not start registration.');
        return;
      }

      setPendingEmail(data.email || email.trim().toLowerCase());
      setMaskedEmail(data.maskedEmail || email.trim().toLowerCase());
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setCooldownSec(Number(data.resendCooldownSec || 60));
      setInfoMsg(data.message || 'We sent a 6-digit verification code to your email.');
      setStep('otp');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleDigitChange(index, rawValue) {
    const cleaned = rawValue.replace(/\D/g, '');
    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    // Handle multi-digit typing / mobile autofill
    if (cleaned.length > 1) {
      const slice = cleaned.slice(0, OTP_LENGTH).split('');
      setOtpDigits(() => {
        const next = Array(OTP_LENGTH).fill('');
        slice.forEach((d, i) => {
          next[i] = d;
        });
        return next;
      });
      const focusIdx = Math.min(OTP_LENGTH - 1, slice.length - 1);
      digitRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < OTP_LENGTH - 1) {
      digitRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyDown(index, e) {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      digitRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      digitRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      digitRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpPaste(e) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!pasted) return;
    e.preventDefault();
    const slice = pasted.slice(0, OTP_LENGTH).split('');
    setOtpDigits(() => {
      const next = Array(OTP_LENGTH).fill('');
      slice.forEach((d, i) => {
        next[i] = d;
      });
      return next;
    });
    const focusIdx = Math.min(OTP_LENGTH - 1, slice.length - 1);
    digitRefs.current[focusIdx]?.focus();
  }

  async function handleVerifySubmit(e) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    const code = otpDigits.join('');
    if (code.length !== OTP_LENGTH) {
      setError('Please enter all 6 digits of the verification code.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: pendingEmail,
          code,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Verification failed.');
        return;
      }

      setUser(data.user);
      toast.success('Email verified!', 'Welcome to ONE-K Clothing.');
      router.push('/shop');
      router.refresh();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (cooldownSec > 0 || resending) return;
    setError('');
    setInfoMsg('');
    setResending(true);
    try {
      const res = await fetch('/api/auth/register/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: pendingEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.retryAfterSec) {
          setCooldownSec(Number(data.retryAfterSec));
        }
        setError(data.error || 'Could not resend verification code.');
        return;
      }

      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setCooldownSec(Number(data.resendCooldownSec || 60));
      setInfoMsg(data.message || 'A new verification code has been sent.');
      digitRefs.current[0]?.focus();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setResending(false);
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
        {step === 'details' ? (
          <>
            <h1 className="font-serif text-3xl font-semibold text-obsidian">Create Account</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Join ONE-K for faster checkout, order tracking, and easy exchanges.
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
                or register with email
              </span>
              <div className="h-px flex-1 bg-linen" />
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div>
                <label htmlFor="fullName" className="block text-xs font-semibold uppercase tracking-wider text-obsidian">
                  Full Name
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Kasun Perera"
                  className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-xs font-semibold uppercase tracking-wider text-obsidian">
                  Email Address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="phone" className="block text-xs font-semibold uppercase tracking-wider text-obsidian">
                  Phone Number
                </label>
                <input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="077 123 4567"
                  className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="password" className="block text-xs font-semibold uppercase tracking-wider text-obsidian">
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="confirmPassword" className="block text-xs font-semibold uppercase tracking-wider text-obsidian">
                    Confirm
                  </label>
                  <input
                    id="confirmPassword"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-obsidian px-4 py-3 text-sm font-semibold text-bone hover:bg-charcoal disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    Send Verification Code
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-ink-muted">
              Already have an account?{' '}
              <Link href="/login" className="font-semibold text-accent hover:underline">
                Sign in
              </Link>
            </p>
          </>
        ) : (
          <>
            <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-accent">
              <MailCheck className="h-5 w-5" />
            </div>
            <h1 className="font-serif text-3xl font-semibold text-obsidian">Verify Your Email</h1>
            <p className="mt-1.5 text-sm text-ink-muted">
              Enter the 6-digit code we sent to{' '}
              <span className="font-semibold text-obsidian">{maskedEmail}</span>.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            {infoMsg && !error && (
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleVerifySubmit} className="mt-6 space-y-5">
              <div
                className="grid grid-cols-6 gap-2"
                onPaste={handleOtpPaste}
                aria-label="6-digit verification code"
              >
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      digitRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    maxLength={OTP_LENGTH}
                    aria-label={`Digit ${idx + 1}`}
                    value={digit}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    className="h-12 w-full rounded-lg border border-linen bg-bone text-center font-mono text-lg font-bold text-obsidian focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                  />
                ))}
              </div>

              <button
                type="submit"
                disabled={submitting || otpDigits.join('').length !== OTP_LENGTH}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-obsidian px-4 py-3 text-sm font-semibold text-bone hover:bg-charcoal disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    Verify & Create Account
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={handleResend}
                disabled={cooldownSec > 0 || resending}
                className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline disabled:cursor-not-allowed disabled:text-ink-muted disabled:no-underline"
              >
                {resending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCw className="h-3.5 w-3.5" />
                )}
                {cooldownSec > 0 ? `Resend code in ${cooldownSec}s` : 'Resend code'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep('details');
                  setError('');
                  setInfoMsg('');
                }}
                className="font-medium text-ink-muted hover:text-obsidian hover:underline"
              >
                Change email
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
