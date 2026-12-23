'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  CreditCard,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  ScanBarcode,
  Search,
  Trash2,
  Loader2,
  History,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { Modal } from '@/components/ui/Modal';
import {
  ThermalReceipt,
  triggerReceiptPrint,
} from '@/components/dashboard/ThermalReceipt';
import { getMaxDiscountPercent } from '@/lib/permissions';
import { formatDateTime, formatLKR, roundMoney } from '@/lib/format';

export default function POSPage() {
  const { user } = useAuth();
  const toast = useToast();
  const searchInputRef = useRef(null);

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [settings, setSettings] = useState({});
  const [recentBills, setRecentBills] = useState([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [discountType, setDiscountType] = useState('amount'); // amount | percent
  const [discountValue, setDiscountValue] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [cashTendered, setCashTendered] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [receiptModal, setReceiptModal] = useState(null);
  const [reprintOpen, setReprintOpen] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, sRes, oRes, cRes] = await Promise.all([
        fetch('/api/products?limit=100', { cache: 'no-store' }),
        fetch('/api/settings', { cache: 'no-store' }),
        fetch('/api/orders?orderType=In-Store&limit=20', { cache: 'no-store' }),
        fetch('/api/users?customersOnly=true', { cache: 'no-store' }),
      ]);
      if (pRes.ok) {
        const pd = await pRes.json();
        setProducts(pd.products || []);
      }
      if (sRes.ok) {
        const sd = await sRes.json();
        setSettings(sd.settings || {});
      }
      if (oRes.ok) {
        const od = await oRes.json();
        setRecentBills(od.orders || []);
      }
      if (cRes.ok) {
        const cd = await cRes.json();
        setCustomers(cd.users || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    searchInputRef.current?.focus();
  }, [loadCatalog]);

  // Flatten variants for fast barcode/SKU scanning
  const allVariants = useMemo(() => {
    const list = [];
    for (const p of products) {
      for (const v of p.variants || []) {
        list.push({
          variantId: v.VariantID,
          productId: p.ProductID,
          productName: p.ProductName,
          categoryName: p.CategoryName,
          size: v.Size,
          color: v.Color,
          sku: v.SKU || '',
          stockQty: Number(v.StockQty || 0),
          unitPrice: Number(p.SellingPrice || 0),
          imageUrl: p.ImageUrl,
        });
      }
    }
    return list;
  }, [products]);

  const filteredVariants = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allVariants.slice(0, 48);
    return allVariants
      .filter(
        (v) =>
          v.productName.toLowerCase().includes(q) ||
          v.sku.toLowerCase().includes(q) ||
          (v.color || '').toLowerCase().includes(q) ||
          (v.size || '').toLowerCase().includes(q) ||
          (v.categoryName || '').toLowerCase().includes(q)
      )
      .slice(0, 48);
  }, [allVariants, query]);

  const addToCart = useCallback(
    (variant) => {
      if (variant.stockQty <= 0) {
        toast.error('Out of stock', `${variant.productName} (${variant.sku}) has 0 units.`);
        return;
      }
      setCart((prev) => {
        const idx = prev.findIndex((i) => i.variantId === variant.variantId);
        if (idx >= 0) {
          if (prev[idx].quantity >= variant.stockQty) {
            toast.error('Stock limit', `Only ${variant.stockQty} available.`);
            return prev;
          }
          const next = [...prev];
          next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
          return next;
        }
        return [...prev, { ...variant, quantity: 1 }];
      });
    },
    [toast]
  );

  // Enter key in search bar adds exact SKU match (barcode scanner friendly!)
  function handleSearchKeyDown(e) {
    if (e.key === 'Enter' && query.trim()) {
      e.preventDefault();
      const q = query.trim().toLowerCase();
      const exactSku = allVariants.find((v) => v.sku.toLowerCase() === q);
      if (exactSku) {
        addToCart(exactSku);
        setQuery('');
      } else if (filteredVariants.length === 1) {
        addToCart(filteredVariants[0]);
        setQuery('');
      }
    }
  }

  function updateQty(variantId, nextQty) {
    setCart((prev) => {
      if (nextQty <= 0) return prev.filter((i) => i.variantId !== variantId);
      return prev.map((i) =>
        i.variantId === variantId
          ? { ...i, quantity: Math.min(i.stockQty, nextQty) }
          : i
      );
    });
  }

  const subTotal = useMemo(
    () => roundMoney(cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0)),
    [cart]
  );

  const maxDiscountPct = getMaxDiscountPercent(user?.RoleName, settings);
  const rawDisc = Number(discountValue || 0);
  const computedDiscount = useMemo(() => {
    if (!Number.isFinite(rawDisc) || rawDisc <= 0) return 0;
    return discountType === 'percent'
      ? roundMoney((subTotal * rawDisc) / 100)
      : roundMoney(rawDisc);
  }, [rawDisc, discountType, subTotal]);

  const effectivePct = subTotal > 0 ? (computedDiscount / subTotal) * 100 : 0;
  const discountExceedsLimit = effectivePct > maxDiscountPct + 0.001;
  const totalDue = roundMoney(Math.max(0, subTotal - computedDiscount));
  const tenderedNum = Number(cashTendered || 0);
  const changeDue =
    paymentMethod === 'Cash' && tenderedNum >= totalDue
      ? roundMoney(tenderedNum - totalDue)
      : 0;

  async function handleCheckout() {
    if (cart.length === 0) return;
    if (discountExceedsLimit) {
      toast.error(
        'Discount exceeds role limit',
        `Maximum allowed for ${user?.RoleName} is ${maxDiscountPct}%.`
      );
      return;
    }
    if (paymentMethod === 'Cash' && cashTendered !== '' && tenderedNum < totalDue) {
      toast.error('Insufficient cash', 'Cash tendered must cover the total amount.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderType: 'In-Store',
          paymentMethod,
          customerId: customerId ? Number(customerId) : null,
          discountType,
          discountValue: rawDisc > 0 ? rawDisc : 0,
          cashTendered:
            paymentMethod === 'Cash' && cashTendered !== '' ? tenderedNum : totalDue,
          items: cart.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Checkout failed', data.error || 'Could not complete sale.');
        return;
      }

      toast.success(
        'Sale completed!',
        `Invoice #OK-${String(data.order.OrderID).padStart(5, '0')} · ${formatLKR(
          data.order.TotalAmount
        )}`
      );
      setReceiptModal(data.order);
      setCart([]);
      setDiscountValue('');
      setCashTendered('');
      setCustomerId('');
      await loadCatalog();
      searchInputRef.current?.focus();
    } catch {
      toast.error('Network error', 'Please retry.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-obsidian">
            POS Billing Terminal
          </h1>
          <p className="text-xs text-ink-muted">
            Scan SKU barcode or search · Press Enter on exact SKU to add instantly · Max discount: {maxDiscountPct}%
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReprintOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-linen bg-white px-3 py-2 text-xs font-semibold text-obsidian hover:bg-sand"
        >
          <History className="h-3.5 w-3.5" />
          Reprint Receipt
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Scanner + Catalog Grid */}
        <div className="space-y-3 xl:col-span-7">
          <div className="relative">
            <ScanBarcode className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-accent" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Scan barcode / type SKU, product name, size or color…"
              className="w-full rounded-xl border border-obsidian/25 bg-white py-3 pl-10 pr-10 text-sm font-medium text-obsidian shadow-sm focus:border-accent focus:outline-none"
            />
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          </div>

          <div className="grid max-h-[calc(100vh-240px)] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
            {loading ? (
              <div className="col-span-full py-12 text-center text-xs text-ink-muted">
                Loading live inventory…
              </div>
            ) : filteredVariants.length === 0 ? (
              <div className="col-span-full rounded-xl border border-dashed border-linen bg-white py-12 text-center text-xs text-ink-muted">
                No matching products or SKUs.
              </div>
            ) : (
              filteredVariants.map((v) => {
                const out = v.stockQty <= 0;
                return (
                  <button
                    key={v.variantId}
                    type="button"
                    disabled={out}
                    onClick={() => addToCart(v)}
                    className={`flex flex-col rounded-xl border p-2.5 text-left transition-all ${
                      out
                        ? 'cursor-not-allowed border-linen bg-sand/60 opacity-55'
                        : 'border-linen bg-white hover:border-obsidian hover:shadow-sm active:scale-[0.98]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="truncate font-mono text-[10px] text-ink-muted">
                        {v.sku}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                          out
                            ? 'bg-red-100 text-red-700'
                            : v.stockQty <= 5
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {out ? 'OUT' : `${v.stockQty}`}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs font-semibold leading-snug text-obsidian">
                      {v.productName}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {[v.size, v.color].filter(Boolean).join(' / ') || 'Standard'}
                    </p>
                    <p className="mt-auto pt-2 text-xs font-bold text-accent tabular-nums">
                      {formatLKR(v.unitPrice)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Current Bill */}
        <div className="flex flex-col rounded-xl border border-linen bg-white shadow-sm xl:col-span-5">
          <div className="flex items-center justify-between border-b border-linen px-4 py-3">
            <h2 className="text-sm font-semibold text-obsidian">
              Current Bill ({cart.reduce((s, i) => s + i.quantity, 0)} items)
            </h2>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                Clear
              </button>
            )}
          </div>

          {/* Optional Customer Link */}
          <div className="border-b border-linen px-4 py-2.5">
            <select
              aria-label="Customer (optional)"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-linen bg-bone px-2.5 py-1.5 text-xs text-obsidian focus:border-obsidian focus:outline-none"
            >
              <option value="">Walk-in Customer</option>
              {customers.map((c) => (
                <option key={c.UserID} value={c.UserID}>
                  {c.FullName} ({c.Phone || c.Email})
                </option>
              ))}
            </select>
          </div>

          {/* Cart Items */}
          <div className="max-h-64 flex-1 divide-y divide-linen/70 overflow-y-auto px-4">
            {cart.length === 0 ? (
              <div className="py-10 text-center text-xs text-ink-muted">
                Tap an item or scan a barcode to start billing.
              </div>
            ) : (
              cart.map((item) => (
                <div key={item.variantId} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-obsidian">
                      {item.productName}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {[item.size, item.color].filter(Boolean).join('/')} · {formatLKR(item.unitPrice)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateQty(item.variantId, item.quantity - 1)}
                      className="flex h-6 w-6 items-center justify-center rounded border border-linen hover:bg-sand"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={item.quantity >= item.stockQty}
                      onClick={() => updateQty(item.variantId, item.quantity + 1)}
                      className="flex h-6 w-6 items-center justify-center rounded border border-linen hover:bg-sand disabled:opacity-40"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="w-20 text-right text-xs font-bold text-obsidian tabular-nums">
                    {formatLKR(item.unitPrice * item.quantity)}
                  </div>
                  <button
                    type="button"
                    onClick={() => updateQty(item.variantId, 0)}
                    aria-label="Remove item"
                    className="p-1 text-ink-muted hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Totals & Payment */}
          <div className="space-y-3 border-t border-linen bg-sand/40 p-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 flex rounded-lg border border-linen bg-white overflow-hidden">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  placeholder={`Discount (max ${maxDiscountPct}%)`}
                  className="w-full px-2.5 py-1.5 text-xs focus:outline-none"
                />
              </div>
              <div className="flex rounded-lg border border-linen bg-white p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setDiscountType('amount')}
                  className={`flex-1 rounded-md ${
                    discountType === 'amount' ? 'bg-obsidian text-bone' : 'text-ink-muted'
                  }`}
                >
                  LKR
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('percent')}
                  className={`flex-1 rounded-md ${
                    discountType === 'percent' ? 'bg-obsidian text-bone' : 'text-ink-muted'
                  }`}
                >
                  %
                </button>
              </div>
            </div>
            {discountExceedsLimit && (
              <p className="text-[11px] font-medium text-red-700">
                Exceeds {user?.RoleName} discount limit ({maxDiscountPct}% max).
              </p>
            )}

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-ink-muted">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatLKR(subTotal)}</span>
              </div>
              {computedDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({effectivePct.toFixed(1)}%)</span>
                  <span className="tabular-nums">-{formatLKR(computedDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-linen pt-1.5 text-base font-bold text-obsidian">
                <span>TOTAL DUE</span>
                <span className="tabular-nums">{formatLKR(totalDue)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('Cash')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                  paymentMethod === 'Cash'
                    ? 'border-obsidian bg-obsidian text-bone'
                    : 'border-linen bg-white text-obsidian'
                }`}
              >
                <Banknote className="h-4 w-4" />
                Cash
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('Card')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                  paymentMethod === 'Card'
                    ? 'border-obsidian bg-obsidian text-bone'
                    : 'border-linen bg-white text-obsidian'
                }`}
              >
                <CreditCard className="h-4 w-4" />
                Card (Sim)
              </button>
            </div>

            {paymentMethod === 'Cash' && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={cashTendered}
                    onChange={(e) => setCashTendered(e.target.value)}
                    placeholder={`Cash received (default ${totalDue.toFixed(0)})`}
                    className="flex-1 rounded-lg border border-linen bg-white px-3 py-2 text-xs font-semibold focus:border-obsidian focus:outline-none"
                  />
                  {[500, 1000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashTendered(String(Math.max(totalDue, amt)))}
                      className="hidden sm:inline-flex rounded-lg border border-linen bg-white px-2 py-2 text-[11px] font-semibold hover:bg-sand"
                    >
                      {amt}
                    </button>
                  ))}
                </div>
                {cashTendered !== '' && (
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-ink-muted">Change to return:</span>
                    <span className={tenderedNum < totalDue ? 'text-red-700' : 'text-emerald-700 tabular-nums'}>
                      {tenderedNum < totalDue
                        ? `Short ${formatLKR(totalDue - tenderedNum)}`
                        : formatLKR(changeDue)}
                    </span>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={cart.length === 0 || submitting || discountExceedsLimit}
              onClick={handleCheckout}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3 text-sm font-bold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                `Complete Sale · ${formatLKR(totalDue)}`
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Receipt Preview & Print Modal */}
      <Modal
        open={Boolean(receiptModal)}
        onClose={() => setReceiptModal(null)}
        title="Thermal Receipt (80 mm)"
        subtitle={
          receiptModal
            ? `Invoice #OK-${String(receiptModal.OrderID).padStart(5, '0')}`
            : ''
        }
        maxWidth="max-w-sm"
      >
        <ThermalReceipt receipt={receiptModal} store={settings} />
        <div className="mt-4 flex gap-2 no-print">
          <button
            type="button"
            onClick={() => triggerReceiptPrint(receiptModal, settings)}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-obsidian py-2.5 text-xs font-semibold text-bone hover:bg-charcoal"
          >
            <Printer className="h-4 w-4" />
            Print Receipt
          </button>
          <button
            type="button"
            onClick={() => setReceiptModal(null)}
            className="rounded-lg border border-linen bg-white px-4 py-2.5 text-xs font-semibold text-obsidian"
          >
            Done
          </button>
        </div>
      </Modal>

      {/* Reprint Recent Bills Modal */}
      <Modal
        open={reprintOpen}
        onClose={() => setReprintOpen(false)}
        title="Recent POS Receipts"
        subtitle="Select any recent in-store bill to view or reprint."
        maxWidth="max-w-lg"
      >
        <div className="divide-y divide-linen">
          {recentBills.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-muted">No in-store bills yet.</p>
          ) : (
            recentBills.map((bill) => (
              <div key={bill.OrderID} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <div>
                  <p className="font-mono font-bold text-obsidian">
                    #OK-{String(bill.OrderID).padStart(5, '0')}
                  </p>
                  <p className="text-ink-muted">
                    {formatDateTime(bill.OrderDate)} · {bill.PaymentMethod} · {bill.CashierName || 'Staff'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-obsidian tabular-nums">
                    {formatLKR(bill.TotalAmount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReprintOpen(false);
                      setReceiptModal(bill);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-linen bg-white px-2.5 py-1.5 font-semibold text-obsidian hover:bg-sand"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    View
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
