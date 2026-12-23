import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export const metadata = {
  title: 'Privacy Policy',
  description: 'How ONE-K (K One Clothing) collects, uses, and protects your personal information.',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted hover:text-obsidian"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Store
      </Link>

      <div className="mt-6 border-b border-linen pb-6">
        <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-sand text-accent">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
          Legal · ONE-K (K One Clothing)
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-2 text-xs text-ink-muted">Last updated: December 2026</p>
      </div>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-obsidian/90">
        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            1. Information We Collect
          </h2>
          <p className="mt-2 text-ink-muted">
            When you create an account, sign in with Google, or place an order with ONE-K (K One Clothing), we collect only the details needed to serve you:
          </p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-muted">
            <li><strong className="text-obsidian">Full name</strong> — to personalize your account and label your orders.</li>
            <li><strong className="text-obsidian">Email address</strong> — including your verified email when signing in via Google Sign-In, used for account authentication, one-time verification codes, and order communications.</li>
            <li><strong className="text-obsidian">Phone number</strong> — to coordinate order confirmations, boutique pickups, and delivery updates.</li>
            <li><strong className="text-obsidian">Delivery address</strong> — to deliver online orders to your location in Sri Lanka.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            2. How We Use Your Information
          </h2>
          <p className="mt-2 text-ink-muted">
            Your personal details are used strictly for <strong className="text-obsidian">order fulfillment</strong> and <strong className="text-obsidian">account authentication</strong>:
          </p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-muted">
            <li>Verifying your identity when you register or sign in with email/password or Google.</li>
            <li>Processing, packing, and delivering orders, and handling returns or exchanges.</li>
            <li>Keeping your session secure using HTTP-only cookies and encrypted password hashes.</li>
          </ul>
          <p className="mt-3 text-ink-muted">
            We do not sell, rent, or trade your personal information with third parties for marketing.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            3. Google Sign-In
          </h2>
          <p className="mt-2 text-ink-muted">
            If you choose <em>Continue with Google</em>, we request only your basic OpenID profile (name, verified email address, and Google account ID). We never access your Google Drive, contacts, emails, or other Google services.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            4. Payments &amp; Data Security
          </h2>
          <p className="mt-2 text-ink-muted">
            ONE-K never stores or logs credit/debit card numbers, expiry dates, or CVV codes. Passwords and one-time verification codes are stored strictly as cryptographic hashes.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            5. Your Choices &amp; Contact
          </h2>
          <p className="mt-2 text-ink-muted">
            You can update your name or phone number anytime on your{' '}
            <Link href="/profile" className="font-semibold text-accent hover:underline">
              Profile page
            </Link>
            . For account removal or privacy questions, contact our Kurunegala boutique using the details in the footer below.
          </p>
        </section>
      </div>
    </div>
  );
}
