'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Package, Repeat, ArrowRight, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { Badge, EmptyState, orderStatusTone, Skeleton } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime, formatLKR, roundMoney } from '@/lib/format';
import {
  calculatePaidAmountForItem,
  isHygieneRestrictedCategory,
  isWithinExchangeWindow,
} from '@/lib/exchanges';

export default function OrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();

  const [orders, setOrders] = useState([]);
  const [exchanges, setExchanges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Exchange request modal state (Exchanges Only — no returns or refunds)
  const [modalOrder, setModalOrder] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [exchangeQty, setExchangeQty] = useState(1);
  const [reason, setReason] = useState('');
  const [replacementVariantId, setReplacementVariantId] = useState('');
  const [diffPayMethod, setDiffPayMethod] = useState('Cash');
  const [catalogVariants, setCatalogVariants] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ordRes, retRes] = await Promise.all([
        fetch('/api/orders?limit=50', { cache: 'no-store' }),
        fetch('/api/returns', { cache: 'no-store' }),
      ]);
      const ordData = await ordRes.json();
      if (!ordRes.ok) throw new Error(ordData.error || 'Failed to load orders.');
      setOrders(ordData.orders || []);
      if (retRes.ok) {
        const retData = await retRes.json();
        setExchanges(retData.returns || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      loadData();
    } else if (!authLoading && !user) {
      setLoading(false);
    }
  }, [authLoading, user, loadData]);

  async function openExchangeModal(order) {
    setModalOrder(order);
    const firstItem = order.items?.[0];
    setSelectedVariantId(firstItem ? String(firstItem.VariantID) : '');
    setExchangeQty(1);
    setReason('');
    setReplacementVariantId('');
    setDiffPayMethod('Cash');
    try {
      const r = await fetch('/api/products?limit=100');
      const d = await r.json();
      const flat = [];
      for (const p of d.products || []) {
        for (const v of p.variants || []) {
          if (v.StockQty > 0) {
            flat.push({
              VariantID: v.VariantID,
              SellingPrice: Number(p.SellingPrice || 0),
              StockQty: Number(v.StockQty || 0),
              label: `${p.ProductName} — ${[v.Size, v.Color].filter(Boolean).join('/')} · ${formatLKR(
                p.SellingPrice
              )} (${v.StockQty} in stock)`,
            });
          }
        }
      }
      setCatalogVariants(flat);
    } catch {
      setCatalogVariants([]);
    }
  }

  const selectedOrderItem = useMemo(() => {
    if (!modalOrder || !selectedVariantId) return null;
    return (modalOrder.items || []).find(
      (i) => String(i.VariantID) === String(selectedVariantId)
    );
  }, [modalOrder, selectedVariantId]);

  const selectedReplacement = useMemo(() => {
    if (!replacementVariantId) return null;
    return catalogVariants.find((v) => String(v.VariantID) === String(replacementVariantId));
  }, [catalogVariants, replacementVariantId]);

  const qtyNum = Math.max(1, Number(exchangeQty || 1));
  const originalPaid = useMemo(() => {
    if (!modalOrder || !selectedOrderItem) return 0;
    return calculatePaidAmountForItem({
      orderSubTotal: modalOrder.SubTotal,
      orderDiscount: modalOrder.Discount,
      unitPrice: selectedOrderItem.UnitPrice,
      quantity: qtyNum,
    });
  }, [modalOrder, selectedOrderItem, qtyNum]);

  const replacementTotal = useMemo(() => {
    if (!selectedReplacement) return 0;
    return roundMoney(selectedReplacement.SellingPrice * qtyNum);
  }, [selectedReplacement, qtyNum]);

  const priceDifference = roundMoney(replacementTotal - originalPaid);
  const isLowerValue = Boolean(selectedReplacement && priceDifference < -0.001);
  const isRestrictedItem = Boolean(
    selectedOrderItem && isHygieneRestrictedCategory(selectedOrderItem.CategoryName)
  );

  async function submitExchangeRequest(e) {
    e.preventDefault();
    if (!modalOrder || !selectedVariantId || !replacementVariantId) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: modalOrder.OrderID,
          variantId: Number(selectedVariantId),
          quantity: qtyNum,
          returnType: 'Exchange',
          reason: reason.trim(),
          replacementVariantId: Number(replacementVariantId),
          differencePaymentMethod: priceDifference > 0 ? diffPayMethod : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Exchange request failed', data.error || 'Could not submit request.');
        return;
      }
      toast.success('Exchange requested', 'Our store supervisor will review your request shortly.');
      setModalOrder(null);
      loadData();
    } catch {
      toast.error('Network error', 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="font-serif text-3xl font-semibold text-obsidian">My Orders</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Sign in to view your order history and request exchanges.
        </p>
        <Link
          href="/login?next=/orders"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-obsidian px-6 py-2.5 text-sm font-semibold text-bone"
        >
          Sign In
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="border-b border-linen pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
          Order History
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
          My Orders &amp; Exchanges
        </h1>
        <p className="mt-1 text-xs text-ink-muted">
          Exchanges Only (No Returns / No Refunds) · Equal or higher value within 7 days.
        </p>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={Package}
            title="No orders yet"
            description="When you place an order online, it will appear here with live status tracking."
            action={
              <Link
                href="/shop"
                className="rounded-full bg-obsidian px-5 py-2.5 text-sm font-semibold text-bone"
              >
                Start Shopping
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order) => {
            const orderExchanges = exchanges.filter((r) => r.OrderID === order.OrderID);
            const withinWindow = isWithinExchangeWindow(order.OrderDate);
            return (
              <div
                key={order.OrderID}
                className="overflow-hidden rounded-xl border border-linen bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linen bg-sand/50 px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                    <div>
                      <span className="text-ink-muted">Order </span>
                      <span className="font-mono font-bold text-obsidian">
                        #OK-{String(order.OrderID).padStart(5, '0')}
                      </span>
                    </div>
                    <div className="text-ink-muted">{formatDateTime(order.OrderDate)}</div>
                    <Badge tone="neutral">{order.OrderType}</Badge>
                    <Badge tone="neutral">{order.PaymentMethod}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={orderStatusTone(order.OrderStatus)}>{order.OrderStatus}</Badge>
                    <span className="text-sm font-bold text-obsidian tabular-nums">
                      {formatLKR(order.TotalAmount)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-linen/70 px-4 sm:px-5">
                  {(order.items || []).map((item) => (
                    <div key={item.OrderItemID} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          href={`/products/${item.ProductID}`}
                          className="font-medium text-obsidian hover:text-accent"
                        >
                          {item.ProductName}
                        </Link>
                        <p className="text-xs text-ink-muted">
                          {[item.Size, item.Color].filter(Boolean).join(' / ')} · Qty {item.Quantity} × {formatLKR(item.UnitPrice)}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-obsidian tabular-nums">
                        {formatLKR(item.Quantity * item.UnitPrice)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-linen bg-bone/60 px-4 py-3 text-xs sm:px-5">
                  <div className="text-ink-muted">
                    {order.DeliveryAddress && (
                      <span>
                        Deliver to: {order.DeliveryAddress}
                        {order.DeliveryCity ? `, ${order.DeliveryCity}` : ''}
                      </span>
                    )}
                  </div>
                  {order.OrderStatus !== 'Cancelled' &&
                    (withinWindow ? (
                      <button
                        type="button"
                        onClick={() => openExchangeModal(order)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-linen bg-white px-3 py-1.5 font-semibold text-obsidian hover:bg-sand"
                      >
                        <Repeat className="h-3.5 w-3.5" />
                        Request Exchange
                      </button>
                    ) : (
                      <span className="text-[11px] text-ink-muted">
                        7-day exchange window closed
                      </span>
                    ))}
                </div>

                {orderExchanges.length > 0 && (
                  <div className="border-t border-linen bg-amber-50/40 px-4 py-2.5 sm:px-5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                      Exchange History
                    </p>
                    <div className="mt-1.5 space-y-1">
                      {orderExchanges.map((ex) => (
                        <div key={ex.ReturnID} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span>
                            <strong>{ex.ReturnType === 'Return' ? 'Return (Legacy)' : 'Exchange'}</strong>: {ex.ProductName} × {ex.Quantity}
                            {ex.ReplacementProductName && ` → ${ex.ReplacementProductName}`}
                            {Number(ex.PriceDifference) > 0 &&
                              ` · Diff ${formatLKR(ex.PriceDifference)}${
                                ex.DifferencePaymentMethod ? ` (${ex.DifferencePaymentMethod})` : ''
                              }`}
                            {` — ${ex.Reason}`}
                          </span>
                          <Badge tone={orderStatusTone(ex.Status)}>{ex.Status}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(modalOrder)}
        onClose={() => setModalOrder(null)}
        title={
          modalOrder
            ? `Request Exchange — #OK-${String(modalOrder.OrderID).padStart(5, '0')}`
            : 'Request Exchange'
        }
        subtitle="Exchanges only (no returns or refunds). Equal or higher value within 7 days."
      >
        <form onSubmit={submitExchangeRequest} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-obsidian">Item to Exchange</label>
            <select
              value={selectedVariantId}
              onChange={(e) => setSelectedVariantId(e.target.value)}
              required
              className="mt-1.5 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            >
              {(modalOrder?.items || []).map((i) => (
                <option key={i.VariantID} value={i.VariantID}>
                  {i.ProductName} ({[i.Size, i.Color].filter(Boolean).join('/')}) — Bought: {i.Quantity}
                </option>
              ))}
            </select>
          </div>

          {isRestrictedItem && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              <p>
                For hygiene reasons, opened makeup and personal accessories ({selectedOrderItem.CategoryName}) cannot be exchanged online. If an item arrived defective, please visit our Kurunegala store for staff inspection.
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-obsidian">Quantity</label>
            <input
              type="number"
              min="1"
              max={selectedOrderItem?.Quantity || 1}
              required
              value={exchangeQty}
              onChange={(e) => setExchangeQty(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-obsidian">
              Replacement Size / Color / Product (Equal or Higher Value)
            </label>
            <select
              value={replacementVariantId}
              onChange={(e) => setReplacementVariantId(e.target.value)}
              required
              className="mt-1.5 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            >
              <option value="">Choose replacement…</option>
              {catalogVariants.map((v) => (
                <option key={v.VariantID} value={v.VariantID} disabled={v.StockQty < qtyNum}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          {selectedOrderItem && selectedReplacement && (
            <div
              className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                isLowerValue
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-linen bg-sand/60 text-obsidian'
              }`}
            >
              <div className="flex justify-between">
                <span>Original paid value (after discount)</span>
                <span className="font-semibold tabular-nums">{formatLKR(originalPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span>Replacement value</span>
                <span className="font-semibold tabular-nums">{formatLKR(replacementTotal)}</span>
              </div>
              <div className="flex justify-between border-t border-black/10 pt-1.5 font-bold">
                <span>{isLowerValue ? 'Shortfall (not allowed)' : 'Balance to pay'}</span>
                <span className="tabular-nums">{formatLKR(Math.abs(priceDifference))}</span>
              </div>
              {isLowerValue && (
                <p className="pt-1 font-medium">
                  Exchanges must be for equal or higher value. Please choose another item.
                </p>
              )}
            </div>
          )}

          {!isLowerValue && selectedReplacement && priceDifference > 0 && (
            <div>
              <label className="block text-xs font-semibold text-obsidian">
                How will you pay the difference ({formatLKR(priceDifference)})?
              </label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {['Cash', 'Card'].map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setDiffPayMethod(method)}
                    className={`rounded-lg border py-2 text-xs font-semibold ${
                      diffPayMethod === method
                        ? 'border-obsidian bg-obsidian text-bone'
                        : 'border-linen bg-white text-obsidian'
                    }`}
                  >
                    {method === 'Card' ? 'Card (In-store / Sim)' : 'Cash'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-obsidian">Reason</label>
            <textarea
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Size too small, prefer another color"
              className="mt-1.5 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOrder(null)}
              className="rounded-lg border border-linen bg-white px-4 py-2 text-xs font-semibold text-obsidian"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || isLowerValue || isRestrictedItem}
              className="rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone disabled:opacity-50"
            >
              {submitting ? 'Submitting…' : 'Submit Exchange Request'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
