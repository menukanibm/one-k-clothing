import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';

export const metadata = {
  title: 'Terms of Service',
  description: 'Terms governing orders, payments, returns, exchanges, and accounts at ONE-K (K One Clothing).',
};

export default function TermsOfServicePage() {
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
          <FileText className="h-5 w-5" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
          Legal · ONE-K (K One Clothing)
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
          Terms of Service
        </h1>
        <p className="mt-2 text-xs text-ink-muted">Last updated: December 2026</p>
      </div>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-obsidian/90">
        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            1. Ordering &amp; Availability
          </h2>
          <p className="mt-2 text-ink-muted">
            All prices on ONE-K (K One Clothing) are listed in Sri Lankan Rupees (LKR). Because our Bangkok-imported pieces are stocked in limited quantities, item availability and final totals are confirmed by our server when your order is placed. If an item becomes unavailable before dispatch, we will contact you promptly to arrange an alternative or cancellation.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            2. Payments (Cash on Delivery &amp; Bank Transfer)
          </h2>
          <p className="mt-2 text-ink-muted">
            Customers may pay via <strong className="text-obsidian">Cash on Delivery (COD)</strong> or in-store cash/card pickup at our Kurunegala boutique. Where direct <strong className="text-obsidian">bank transfer</strong> is arranged with our team, orders are dispatched once payment receipt is confirmed. Please note that online card selection during checkout is currently a simulated demo option; we never collect card numbers, expiry dates, or CVV codes through the website.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            3. Returns &amp; Exchanges
          </h2>
          <p className="mt-2 text-ink-muted">
            Unworn, unwashed items with original tags intact may be requested for return or exchange within <strong className="text-obsidian">7 days</strong> of purchase or delivery. You can submit a request directly from your{' '}
            <Link href="/orders" className="font-semibold text-accent hover:underline">
              My Orders
            </Link>{' '}
            page or bring the item with your receipt to our Kurunegala store.
          </p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-muted">
            <li>Exchanges depend on available stock for the requested size or color.</li>
            <li>For hygiene reasons, opened makeup or personal accessories are not eligible unless defective on arrival.</li>
            <li>All return and exchange requests are subject to review and approval by a store supervisor.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            4. Account Usage
          </h2>
          <p className="mt-2 text-ink-muted">
            You are responsible for keeping your account credentials and email verification codes confidential and for providing accurate contact and delivery information. Accounts found misusing the ordering, return, or verification systems may be deactivated at our discretion. If you link your account via Google Sign-In, password login is disabled to protect your account.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-xl font-semibold text-obsidian">
            5. Updates &amp; Contact
          </h2>
          <p className="mt-2 text-ink-muted">
            We may update these terms occasionally to reflect store policies. Questions can be directed to our Kurunegala boutique using the contact details in the footer, and you can review how we handle your data in our{' '}
            <Link href="/privacy" className="font-semibold text-accent hover:underline">
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
