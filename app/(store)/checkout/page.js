'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Banknote,
  CreditCard,
  Loader2,
  Lock,
  ShoppingBag,
  ShieldCheck,
} from 'lucide-react';
import { useCart } from '@/components/providers/CartProvider';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState } from '@/components/ui/Feedback';
import { formatLKR } from '@/lib/format';

export default function CheckoutPage() {
  const router = useRouter();
  const { items, hydrated, subTotal, clearCart } = useCart();
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();

  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('Kurunegala');
  const [deliveryPhone, setDeliveryPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.Phone && !deliveryPhone) {
      setDeliveryPhone(user.Phone);
    }
  }, [user, deliveryPhone]);

  if (!hydrated || authLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-sm text-ink-muted">
        Preparing checkout…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <Lock className="mx-auto h-10 w-10 text-accent" />
        <h1 className="mt-3 font-serif text-3xl font-semibold text-obsidian">
          Sign in to checkout
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          Please sign in or create an account so we can link your order and track its delivery status.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/login?next=/checkout"
            className="rounded-full bg-obsidian px-6 py-2.5 text-sm font-semibold text-bone"
          >
            Sign In
          </Link>
          <Link
            href="/register"
            className="rounded-full border border-obsidian px-6 py-2.5 text-sm font-semibold text-obsidian"
          >
            Register
          </Link>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <EmptyState
          icon={ShoppingBag}
          title="Your bag is empty"
          description="Add items before heading to checkout."
          action={
            <Link
              href="/shop"
              className="rounded-full bg-obsidian px-5 py-2.5 text-sm font-semibold text-bone"
            >
              Browse Shop
            </Link>
          }
        />
      </div>
    );
  }

  async function handlePlaceOrder(e) {
    e.preventDefault();
    setError('');
    if (!deliveryAddress.trim()) {
      setError('Please enter your delivery address.');
      return;
    }
    if (!deliveryPhone.trim()) {
      setError('Please enter a contact phone number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderType: 'Online',
          paymentMethod,
          deliveryAddress: deliveryAddress.trim(),
          deliveryCity: deliveryCity.trim(),
          deliveryPhone: deliveryPhone.trim(),
          notes: notes.trim(),
          // Send only variant IDs and quantities — server computes authoritative prices!
          items: items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not place your order.');
        return;
      }

      clearCart();
      toast.success(
        'Order placed!',
        `Order #OK-${String(data.order.OrderID).padStart(5, '0')} confirmed.`
      );
      router.push('/orders');
    } catch {
      setError('Network error while placing your order.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="border-b border-linen pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
          Secure Order
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
          Checkout
        </h1>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <form
        onSubmit={handlePlaceOrder}
        className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12"
      >
        <div className="space-y-6 lg:col-span-7">
          {/* Delivery Details */}
          <div className="rounded-xl border border-linen bg-white p-5 sm:p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-obsidian">
              1. Delivery Details
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="address" className="block text-xs font-semibold text-obsidian">
                  Delivery Address *
                </label>
                <textarea
                  id="address"
                  rows={2}
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="House number, street, landmark"
                  className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="city" className="block text-xs font-semibold text-obsidian">
                    City / Town
                  </label>
                  <input
                    id="city"
                    type="text"
                    value={deliveryCity}
                    onChange={(e) => setDeliveryCity(e.target.value)}
                    placeholder="Kurunegala"
                    className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="phone" className="block text-xs font-semibold text-obsidian">
                    Contact Phone *
                  </label>
                  <input
                    id="phone"
                    type="tel"
                    required
                    value={deliveryPhone}
                    onChange={(e) => setDeliveryPhone(e.target.value)}
                    placeholder="077 123 4567"
                    className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="notes" className="block text-xs font-semibold text-obsidian">
                  Order Notes (Optional)
                </label>
                <input
                  id="notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferred delivery window or boutique pickup note"
                  className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Payment Method */}
          <div className="rounded-xl border border-linen bg-white p-5 sm:p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-obsidian">
              2. Payment Method
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('Cash')}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                  paymentMethod === 'Cash'
                    ? 'border-obsidian bg-sand/70 ring-1 ring-obsidian'
                    : 'border-linen bg-bone hover:border-obsidian/40'
                }`}
              >
                <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
                <div>
                  <p className="text-sm font-semibold text-obsidian">Cash on Delivery</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Pay in LKR upon delivery or boutique pickup.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('Card')}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                  paymentMethod === 'Card'
                    ? 'border-obsidian bg-sand/70 ring-1 ring-obsidian'
                    : 'border-linen bg-bone hover:border-obsidian/40'
                }`}
              >
                <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
                <div>
                  <p className="text-sm font-semibold text-obsidian">Card (Simulated)</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Demo confirmation only. No card data is collected.
                  </p>
                </div>
              </button>
            </div>

            {paymentMethod === 'Card' && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p>
                  <strong>Simulated card payment:</strong> Clicking Place Order records a simulated Card payment. ONE-K never asks for, stores, or logs card numbers, expiry dates, or CVV codes.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Summary */}
        <aside className="lg:col-span-5">
          <div className="sticky top-28 rounded-xl border border-linen bg-white p-5 sm:p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-obsidian">
              Order Summary ({items.reduce((s, i) => s + i.quantity, 0)} items)
            </h2>
            <div className="mt-4 divide-y divide-linen">
              {items.map((item) => (
                <div key={item.variantId} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-obsidian">{item.productName}</p>
                    <p className="text-xs text-ink-muted">
                      {[item.size, item.color].filter(Boolean).join(' / ')} × {item.quantity}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-obsidian tabular-nums">
                    {formatLKR(item.unitPrice * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2 border-t border-linen pt-4 text-sm">
              <div className="flex justify-between text-ink-muted">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatLKR(subTotal)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-obsidian">
                <span>Estimated Total</span>
                <span className="tabular-nums">{formatLKR(subTotal)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-obsidian px-4 py-3.5 text-sm font-semibold text-bone hover:bg-charcoal disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Confirming Order…
                </>
              ) : (
                `Place Order · ${paymentMethod === 'Card' ? 'Simulated Card' : 'Cash'}`
              )}
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
