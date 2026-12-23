'use client';

import Link from 'next/link';
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useCart } from '@/components/providers/CartProvider';
import { EmptyState } from '@/components/ui/Feedback';
import { formatLKR } from '@/lib/format';

export default function CartPage() {
  const { items, hydrated, subTotal, updateQuantity, removeItem, clearCart } = useCart();

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-ink-muted">
        Loading your shopping bag…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex items-end justify-between border-b border-linen pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
            Your Selection
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
            Shopping Bag
          </h1>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-medium text-red-700 hover:underline"
          >
            Clear bag
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={ShoppingBag}
            title="Your bag is empty"
            description="Explore our latest Bangkok arrivals and add your favorite pieces."
            action={
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 rounded-full bg-obsidian px-5 py-2.5 text-sm font-semibold text-bone hover:bg-charcoal"
              >
                Continue Shopping
                <ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            {items.map((item) => (
              <div
                key={item.variantId}
                className="flex gap-4 rounded-xl border border-linen bg-white p-3.5 sm:p-4"
              >
                <Link
                  href={`/products/${item.productId}`}
                  className="h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-sand"
                >
                  {item.imageUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={item.imageUrl}
                      alt={item.productName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-serif text-xs text-ink-muted">
                      ONE-K
                    </div>
                  )}
                </Link>

                <div className="flex min-w-0 flex-1 flex-col justify-between">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/products/${item.productId}`}
                        className="line-clamp-1 text-sm font-semibold text-obsidian hover:text-accent"
                      >
                        {item.productName}
                      </Link>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {[item.size, item.color].filter(Boolean).join(' / ') || 'Standard'}
                        {item.sku ? ` · ${item.sku}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(item.variantId)}
                      aria-label={`Remove ${item.productName}`}
                      className="rounded-md p-1.5 text-ink-muted hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center rounded-lg border border-linen bg-bone">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                        className="flex h-8 w-8 items-center justify-center text-obsidian hover:bg-sand"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-8 text-center text-xs font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        disabled={item.quantity >= Number(item.stockQty || 99)}
                        onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                        className="flex h-8 w-8 items-center justify-center text-obsidian hover:bg-sand disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="text-right">
                      <p className="text-sm font-bold text-obsidian tabular-nums">
                        {formatLKR(item.unitPrice * item.quantity)}
                      </p>
                      <p className="text-[11px] text-ink-muted tabular-nums">
                        {formatLKR(item.unitPrice)} each
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <aside className="lg:col-span-4">
            <div className="sticky top-28 rounded-xl border border-linen bg-white p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-obsidian">
                Order Summary
              </h2>
              <div className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between text-ink-muted">
                  <span>Estimated Subtotal</span>
                  <span className="font-semibold text-obsidian tabular-nums">
                    {formatLKR(subTotal)}
                  </span>
                </div>
                <div className="flex justify-between text-ink-muted">
                  <span>Delivery</span>
                  <span className="text-xs">Calculated / free pickup</span>
                </div>
                <div className="border-t border-linen pt-3 flex justify-between text-base font-bold text-obsidian">
                  <span>Total</span>
                  <span className="tabular-nums">{formatLKR(subTotal)}</span>
                </div>
              </div>
              <p className="mt-3 text-[11px] text-ink-muted leading-relaxed">
                Final prices and live stock availability are verified by the server when you place your order.
              </p>
              <Link
                href="/checkout"
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-obsidian px-4 py-3 text-sm font-semibold text-bone hover:bg-charcoal"
              >
                Proceed to Checkout
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/shop"
                className="mt-2.5 block w-full py-2 text-center text-xs font-semibold text-ink-muted hover:text-obsidian"
              >
                Continue shopping
              </Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
