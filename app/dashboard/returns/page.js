'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Plus, X, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { hasPermission } from '@/lib/permissions';
import { Badge, orderStatusTone } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime } from '@/lib/format';

export default function DashboardReturnsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canApprove = hasPermission(user?.RoleName, 'APPROVE_RETURN');

  const [returns, setReturns] = useState([]);
  const [orders, setOrders] = useState([]);
  const [catalogVariants, setCatalogVariants] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [returnType, setReturnType] = useState('Return');
  const [replacementVariantId, setReplacementVariantId] = useState('');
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
        setReturns(d.returns || []);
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
              StockQty: v.StockQty,
              label: `${p.ProductName} (${[v.Size, v.Color].filter(Boolean).join('/')}) [${v.SKU}] — ${v.StockQty} left`,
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
          quantity: Number(quantity),
          returnType,
          reason: reason.trim(),
          replacementVariantId:
            returnType === 'Exchange' && replacementVariantId
              ? Number(replacementVariantId)
              : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Request failed', data.error);
        return;
      }
      toast.success('Return request logged');
      setCreateOpen(false);
      setOrderId('');
      setVariantId('');
      setQuantity(1);
      setReason('');
      setReplacementVariantId('');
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
        action === 'Approve' ? 'Request approved' : 'Request rejected',
        action === 'Approve'
          ? 'Inventory updated atomically and logged.'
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
            Returns & Exchanges
          </h1>
          <p className="text-xs text-ink-muted">
            Approving a return restores stock once. Approving an exchange restores the returned item and deducts the replacement in one transaction.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone hover:bg-charcoal"
        >
          <Plus className="h-4 w-4" />
          New Request
        </button>
      </div>

      <div className="flex gap-2">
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
                <th className="px-4 py-3">Returned Item</th>
                <th className="px-4 py-3">Replacement</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                {canApprove && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-linen/70">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-ink-muted">
                    Loading requests…
                  </td>
                </tr>
              ) : returns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-ink-muted">
                    No return or exchange requests found.
                  </td>
                </tr>
              ) : (
                returns.map((r) => (
                  <tr key={r.ReturnID} className="hover:bg-bone/50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-mono font-bold text-obsidian">
                        #RET-{r.ReturnID}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Order #OK-{String(r.OrderID).padStart(5, '0')}
                      </p>
                      <p className="text-[10px] text-ink-muted">{formatDateTime(r.RequestDate)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={r.ReturnType === 'Exchange' ? 'info' : 'neutral'}>
                        {r.ReturnType}
                      </Badge>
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
                      {r.ReturnType === 'Exchange' && r.ReplacementProductName ? (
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
                            <button
                              type="button"
                              disabled={processingId === r.ReturnID}
                              onClick={() => processRequest(r.ReturnID, 'Approve')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              Approve
                            </button>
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Return / Exchange Request"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-obsidian">Type</label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {['Return', 'Exchange'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setReturnType(t)}
                  className={`rounded-lg border py-2 text-xs font-semibold ${
                    returnType === t
                      ? 'border-obsidian bg-obsidian text-bone'
                      : 'border-linen bg-white text-obsidian'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-obsidian">Order *</label>
            <select
              required
              value={orderId}
              onChange={(e) => {
                setOrderId(e.target.value);
                setVariantId('');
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
            <label className="block text-xs font-semibold text-obsidian">Item Returned *</label>
            <select
              required
              disabled={!selectedOrder}
              value={variantId}
              onChange={(e) => setVariantId(e.target.value)}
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

          {returnType === 'Exchange' && (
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
                  <option key={v.VariantID} value={v.VariantID} disabled={v.StockQty <= 0}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-obsidian">Quantity *</label>
            <input
              type="number"
              min="1"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>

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
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit Request
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
