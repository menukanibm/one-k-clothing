'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Plus, X, Loader2, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { hasPermission } from '@/lib/permissions';
import { Badge, orderStatusTone } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime, formatLKR, roundMoney } from '@/lib/format';
import {
  calculatePaidAmountForItem,
  isHygieneRestrictedCategory,
} from '@/lib/exchanges';

export default function DashboardExchangesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canApprove = hasPermission(user?.RoleName, 'APPROVE_RETURN');

  const [exchanges, setExchanges] = useState([]);
  const [orders, setOrders] = useState([]);
  const [catalogVariants, setCatalogVariants] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Create Exchange modal (Exchanges Only — no Return/Refund option)
  const [createOpen, setCreateOpen] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [replacementVariantId, setReplacementVariantId] = useState('');
  const [diffPayMethod, setDiffPayMethod] = useState('Cash');
  const [isDefective, setIsDefective] = useState(false);
  const [defectiveNote, setDefectiveNote] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [processingId, setProcessingId] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      const [rRes, oRes, pRes] = await Promise.all([
        fetch(`/api/returns${qs}`, { cache: 'no-store' }),
        fetch('/api/orders?limit=50', { cache: 'no-store' }),
        fetch('/api/products?limit=100'),
      ]);
      if (rRes.ok) {
        const d = await rRes.json();
        setExchanges(d.returns || []);
      }
      if (oRes.ok) {
        const od = await oRes.json();
        setOrders((od.orders || []).filter((o) => o.OrderStatus !== 'Cancelled'));
      }
      if (pRes.ok) {
        const pd = await pRes.json();
        const flat = [];
        for (const p of pd.products || []) {
          for (const v of p.variants || []) {
            flat.push({
              VariantID: v.VariantID,
              SellingPrice: Number(p.SellingPrice || 0),
              StockQty: Number(v.StockQty || 0),
              label: `${p.ProductName} (${[v.Size, v.Color].filter(Boolean).join('/')}) [${v.SKU}] · ${formatLKR(
                p.SellingPrice
              )} — ${v.StockQty} left`,
            });
          }
        }
        setCatalogVariants(flat);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedOrder = orders.find((o) => String(o.OrderID) === String(orderId));
  const selectedOrderItem = (selectedOrder?.items || []).find(
    (i) => String(i.VariantID) === String(variantId)
  );
  const selectedReplacement = catalogVariants.find(
    (v) => String(v.VariantID) === String(replacementVariantId)
  );

  const qtyNum = Math.max(1, Number(quantity || 1));
  const originalPaid = useMemo(() => {
    if (!selectedOrder || !selectedOrderItem) return 0;
    return calculatePaidAmountForItem({
      orderSubTotal: selectedOrder.SubTotal,
      orderDiscount: selectedOrder.Discount,
      unitPrice: selectedOrderItem.UnitPrice,
      quantity: qtyNum,
    });
  }, [selectedOrder, selectedOrderItem, qtyNum]);

  const replacementTotal = selectedReplacement
    ? roundMoney(selectedReplacement.SellingPrice * qtyNum)
    : 0;
  const priceDifference = roundMoney(replacementTotal - originalPaid);
  const isLowerValue = Boolean(selectedReplacement && priceDifference < -0.001);
  const isRestrictedCategory = Boolean(
    selectedOrderItem && isHygieneRestrictedCategory(selectedOrderItem.CategoryName)
  );

  async function handleCreate(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: Number(orderId),
          variantId: Number(variantId),
          quantity: qtyNum,
          returnType: 'Exchange',
          reason: reason.trim(),
          replacementVariantId: Number(replacementVariantId),
          differencePaymentMethod: priceDifference > 0 ? diffPayMethod : null,
          isDefective: isRestrictedCategory ? isDefective : false,
          defectiveNote: isRestrictedCategory && isDefective ? defectiveNote.trim() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Request failed', data.error);
        return;
      }
      toast.success('Exchange request created');
      setCreateOpen(false);
      setOrderId('');
      setVariantId('');
      setQuantity(1);
      setReason('');
      setReplacementVariantId('');
      setDiffPayMethod('Cash');
      setIsDefective(false);
      setDefectiveNote('');
      loadData();
    } catch {
      toast.error('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  async function processRequest(returnId, action) {
    setProcessingId(returnId);
    try {
      const res = await fetch(`/api/returns/${returnId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Action failed', data.error);
        return;
      }
      toast.success(
        action === 'Approve' ? 'Exchange approved' : 'Request rejected',
        action === 'Approve'
          ? 'Old item restored and replacement deducted atomically.'
          : undefined
      );
      loadData();
    } catch {
      toast.error('Network error');
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-obsidian">
            Exchanges Queue
          </h1>
          <p className="text-xs text-ink-muted">
            Exchanges Only (No Returns / No Refunds). Equal or higher value within 7 days. Older Return records remain visible as read-only history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone hover:bg-charcoal"
        >
          <Plus className="h-4 w-4" />
          New Exchange
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {['', 'Pending', 'Approved', 'Rejected'].map((st) => (
          <button
            key={st || 'all'}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              statusFilter === st
                ? 'border-obsidian bg-obsidian text-bone'
                : 'border-linen bg-white text-obsidian'
            }`}
          >
            {st || 'All'}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-linen bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="px-4 py-3">ID / Order</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Original Item</th>
                <th className="px-4 py-3">Replacement</th>
                <th className="px-4 py-3">Price Diff</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                {canApprove && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-linen/70">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-ink-muted">
                    Loading requests…
                  </td>
                </tr>
              ) : exchanges.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-ink-muted">
                    No exchange requests found.
                  </td>
                </tr>
              ) : (
                exchanges.map((r) => {
                  const isLegacyReturn = r.ReturnType === 'Return';
                  return (
                    <tr key={r.ReturnID} className="hover:bg-bone/50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono font-bold text-obsidian">
                          {isLegacyReturn ? `#RET-${r.ReturnID}` : `#EX-${r.ReturnID}`}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          Order #OK-{String(r.OrderID).padStart(5, '0')}
                        </p>
                        <p className="text-[10px] text-ink-muted">{formatDateTime(r.RequestDate)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={isLegacyReturn ? 'neutral' : 'info'}>
                          {isLegacyReturn ? 'Return (Legacy)' : 'Exchange'}
                        </Badge>
                        {r.IsDefective && (
                          <Badge tone="warning" className="mt-1">Defective</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-obsidian">
                          {r.ProductName} × {r.Quantity}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {[r.Size, r.Color].filter(Boolean).join('/')} · {r.SKU}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {r.ReplacementProductName ? (
                          <div>
                            <p className="font-medium text-obsidian">{r.ReplacementProductName}</p>
                            <p className="text-[11px]">
                              {[r.ReplacementSize, r.ReplacementColor].filter(Boolean).join('/')} · {r.ReplacementSKU}
                            </p>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {r.PriceDifference !== null && r.PriceDifference !== undefined ? (
                          <div>
                            <p className="font-semibold text-obsidian">
                              {Number(r.PriceDifference) > 0
                                ? `+${formatLKR(r.PriceDifference)}`
                                : 'Equal value'}
                            </p>
                            {r.DifferencePaymentMethod && (
                              <p className="text-[10px] text-ink-muted">
                                Paid: {r.DifferencePaymentMethod}
                              </p>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-[200px] text-ink-muted">
                        <p>{r.Reason}</p>
                        {r.ApprovedByName && (
                          <p className="mt-0.5 text-[10px]">By: {r.ApprovedByName}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={orderStatusTone(r.Status)}>{r.Status}</Badge>
                      </td>
                      {canApprove && (
                        <td className="px-4 py-3 text-right">
                          {r.Status === 'Pending' ? (
                            <div className="inline-flex items-center gap-1">
                              {!isLegacyReturn && (
                                <button
                                  type="button"
                                  disabled={processingId === r.ReturnID}
                                  onClick={() => processRequest(r.ReturnID, 'Approve')}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                                >
                                  <Check className="h-3 w-3" />
                                  Approve
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={processingId === r.ReturnID}
                                onClick={() => processRequest(r.ReturnID, 'Reject')}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
                              >
                                <X className="h-3 w-3" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-ink-muted">Processed</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Exchange Request"
        subtitle="Exchanges only — replacement must be equal or higher value."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-obsidian">Order *</label>
            <select
              required
              value={orderId}
              onChange={(e) => {
                setOrderId(e.target.value);
                setVariantId('');
                setIsDefective(false);
              }}
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-xs"
            >
              <option value="">Select order…</option>
              {orders.map((o) => (
                <option key={o.OrderID} value={o.OrderID}>
                  #OK-{String(o.OrderID).padStart(5, '0')} · {o.OrderType} · {o.CustomerName || 'Walk-in'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-obsidian">Original Item *</label>
            <select
              required
              disabled={!selectedOrder}
              value={variantId}
              onChange={(e) => {
                setVariantId(e.target.value);
                setIsDefective(false);
              }}
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-xs disabled:opacity-50"
            >
              <option value="">Select item from order…</option>
              {(selectedOrder?.items || []).map((i) => (
                <option key={i.VariantID} value={i.VariantID}>
                  {i.ProductName} ({[i.Size, i.Color].filter(Boolean).join('/')}) — Bought: {i.Quantity}
                </option>
              ))}
            </select>
          </div>

          {isRestrictedCategory && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p>
                  <strong>Hygiene-restricted category ({selectedOrderItem.CategoryName}):</strong> Exchanges are blocked unless staff inspect and mark the item as defective on arrival.
                </p>
              </div>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={isDefective}
                  onChange={(e) => setIsDefective(e.target.checked)}
                />
                Staff verified: Defective on arrival
              </label>
              {isDefective && (
                <input
                  type="text"
                  required
                  value={defectiveNote}
                  onChange={(e) => setDefectiveNote(e.target.value)}
                  placeholder="Describe defect (e.g. broken clasp, cracked cap)"
                  className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                />
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-obsidian">
              Replacement Variant *
            </label>
            <select
              required
              value={replacementVariantId}
              onChange={(e) => setReplacementVariantId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-xs"
            >
              <option value="">Choose replacement…</option>
              {catalogVariants.map((v) => (
                <option key={v.VariantID} value={v.VariantID} disabled={v.StockQty < qtyNum}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-obsidian">Quantity *</label>
            <input
              type="number"
              min="1"
              max={selectedOrderItem?.Quantity || 1}
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>

          {selectedOrderItem && selectedReplacement && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                isLowerValue
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-linen bg-sand/60 text-obsidian'
              }`}
            >
              <div className="flex justify-between">
                <span>Original paid (after discount)</span>
                <span className="font-semibold tabular-nums">{formatLKR(originalPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span>Replacement value</span>
                <span className="font-semibold tabular-nums">{formatLKR(replacementTotal)}</span>
              </div>
              <div className="flex justify-between border-t border-black/10 pt-1 font-bold">
                <span>{isLowerValue ? 'Shortfall (blocked)' : 'Price difference'}</span>
                <span className="tabular-nums">{formatLKR(Math.abs(priceDifference))}</span>
              </div>
            </div>
          )}

          {!isLowerValue && selectedReplacement && priceDifference > 0 && (
            <div>
              <label className="block text-xs font-semibold text-obsidian">
                Difference Payment Method ({formatLKR(priceDifference)}) *
              </label>
              <div className="mt-1 grid grid-cols-2 gap-2">
                {['Cash', 'Card'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDiffPayMethod(m)}
                    className={`rounded-lg border py-2 text-xs font-semibold ${
                      diffPayMethod === m
                        ? 'border-obsidian bg-obsidian text-bone'
                        : 'border-linen bg-white text-obsidian'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-obsidian">Reason *</label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Wrong size, defective zip"
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-linen bg-white px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || isLowerValue || (isRestrictedCategory && !isDefective)}
              className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit Exchange
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
