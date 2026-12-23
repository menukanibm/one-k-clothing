'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDownUp,
  History,
  Loader2,
  Package,
  Search,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { hasPermission } from '@/lib/permissions';
import { Badge } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime } from '@/lib/format';

function InventoryContent() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();
  const canManage = hasPermission(user?.RoleName, 'MANAGE_INVENTORY');

  const [tab, setTab] = useState('stock'); // stock | logs
  const [summary, setSummary] = useState({});
  const [variants, setVariants] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(searchParams.get('filter') || 'all');
  const [logSearch, setLogSearch] = useState('');
  const [logType, setLogType] = useState('');

  const [adjustModal, setAdjustModal] = useState(null);
  const [changeType, setChangeType] = useState('Stock-In');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [threshold, setThreshold] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ filter });
      if (search.trim()) qs.set('search', search.trim());
      if (logSearch.trim()) qs.set('logSearch', logSearch.trim());
      if (logType) qs.set('logType', logType);

      const res = await fetch(`/api/inventory?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setSummary(data.summary || {});
        setVariants(data.variants || []);
        setLogs(data.logs || []);
      } else {
        toast.error('Load failed', data.error);
      }
    } finally {
      setLoading(false);
    }
  }, [filter, search, logSearch, logType, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openAdjust(variant, defaultType = 'Stock-In') {
    setAdjustModal(variant);
    setChangeType(defaultType);
    setQty('');
    setReason('');
    setThreshold(String(variant.LowStockThreshold ?? 5));
  }

  async function handleAdjustSubmit(e) {
    e.preventDefault();
    if (!adjustModal) return;
    setSaving(true);
    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: adjustModal.VariantID,
          changeType,
          quantity: Number(qty),
          reason: reason.trim(),
          lowStockThreshold: threshold === '' ? undefined : Number(threshold),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Adjustment failed', data.error);
        return;
      }
      toast.success(
        'Stock updated',
        `${adjustModal.SKU} is now ${data.variant.StockQty} pcs.`
      );
      setAdjustModal(null);
      loadData();
    } catch {
      toast.error('Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-obsidian">
            Inventory & Stock Logs
          </h1>
          <p className="text-xs text-ink-muted">
            Every stock-in, damaged item, and adjustment is recorded transactionally in InventoryLogs.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-linen bg-white p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
              tab === 'stock' ? 'bg-obsidian text-bone' : 'text-ink-muted hover:text-obsidian'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Stock Levels
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
              tab === 'logs' ? 'bg-obsidian text-bone' : 'text-ink-muted hover:text-obsidian'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Movement Logs
          </button>
        </div>
      </div>

      {/* Summary pills */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => { setTab('stock'); setFilter('all'); }}
          className={`rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'all' ? 'border-obsidian bg-white' : 'border-linen bg-white/70'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Variants</p>
          <p className="mt-1 text-xl font-bold text-obsidian tabular-nums">{summary.TotalVariants ?? 0}</p>
        </button>
        <div className="rounded-xl border border-linen bg-white p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Total Units</p>
          <p className="mt-1 text-xl font-bold text-obsidian tabular-nums">{summary.TotalUnits ?? 0}</p>
        </div>
        <button
          type="button"
          onClick={() => { setTab('stock'); setFilter('low'); }}
          className={`rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'low' ? 'border-amber-600 bg-amber-50' : 'border-linen bg-white'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">Low Stock</p>
          <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">{summary.LowStockCount ?? 0}</p>
        </button>
        <button
          type="button"
          onClick={() => { setTab('stock'); setFilter('out'); }}
          className={`rounded-xl border p-3.5 text-left transition-colors ${
            filter === 'out' ? 'border-red-600 bg-red-50' : 'border-linen bg-white'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-red-800">Out of Stock</p>
          <p className="mt-1 text-xl font-bold text-red-700 tabular-nums">{summary.OutOfStockCount ?? 0}</p>
        </button>
      </div>

      {tab === 'stock' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, product, size, or color…"
                className="w-full rounded-lg border border-linen bg-white py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="rounded-lg border border-linen bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="all">All Variants</option>
              <option value="alert">Low + Out of Stock</option>
              <option value="low">Low Stock Only</option>
              <option value="out">Out of Stock Only</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-xl border border-linen bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Product / Variant</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-right">Alert At</th>
                    {canManage && <th className="px-4 py-3 text-right">Adjust</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-linen/70">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                        Loading inventory…
                      </td>
                    </tr>
                  ) : variants.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                        No matching variants.
                      </td>
                    </tr>
                  ) : (
                    variants.map((v) => {
                      const isOut = v.StockQty === 0;
                      const isLow = !isOut && v.StockQty <= v.LowStockThreshold;
                      return (
                        <tr key={v.VariantID} className="hover:bg-bone/50">
                          <td className="px-4 py-3 font-mono font-semibold text-obsidian">{v.SKU}</td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-obsidian">{v.ProductName}</p>
                            <p className="text-[11px] text-ink-muted">
                              {[v.Size, v.Color].filter(Boolean).join(' / ') || 'Standard'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-ink-muted">{v.CategoryName}</td>
                          <td className="px-4 py-3 text-right">
                            <Badge tone={isOut ? 'danger' : isLow ? 'warning' : 'success'}>
                              {v.StockQty}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right text-ink-muted tabular-nums">
                            {v.LowStockThreshold}
                          </td>
                          {canManage && (
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => openAdjust(v)}
                                className="inline-flex items-center gap-1 rounded-md border border-linen bg-white px-2.5 py-1 text-[11px] font-semibold text-obsidian hover:bg-sand"
                              >
                                <ArrowDownUp className="h-3 w-3" />
                                Adjust
                              </button>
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
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search reason, SKU, product, or staff…"
                className="w-full rounded-lg border border-linen bg-white py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={logType}
              onChange={(e) => setLogType(e.target.value)}
              className="rounded-lg border border-linen bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="">All Movement Types</option>
              <option value="Stock-In">Stock-In</option>
              <option value="Sale">Sale</option>
              <option value="Return">Return</option>
              <option value="Damaged">Damaged</option>
              <option value="Adjustment">Adjustment</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-xl border border-linen bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Product / SKU</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Change</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-linen/70">
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                        No log entries match your filter.
                      </td>
                    </tr>
                  ) : (
                    logs.map((l) => (
                      <tr key={l.LogID} className="hover:bg-bone/50">
                        <td className="px-4 py-2.5 whitespace-nowrap text-ink-muted">
                          {formatDateTime(l.LogDate)}
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-obsidian">{l.ProductName}</p>
                          <p className="font-mono text-[10px] text-ink-muted">
                            {l.SKU} ({[l.Size, l.Color].filter(Boolean).join('/')})
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge
                            tone={
                              l.ChangeType === 'Stock-In' || l.ChangeType === 'Return'
                                ? 'success'
                                : l.ChangeType === 'Damaged'
                                ? 'danger'
                                : 'neutral'
                            }
                          >
                            {l.ChangeType}
                          </Badge>
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-bold tabular-nums ${
                            l.QuantityChanged >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {l.QuantityChanged > 0 ? `+${l.QuantityChanged}` : l.QuantityChanged}
                        </td>
                        <td className="px-4 py-2.5 text-ink-muted">{l.Reason || '—'}</td>
                        <td className="px-4 py-2.5 text-obsidian">{l.UpdatedByName || 'System'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(adjustModal)}
        onClose={() => setAdjustModal(null)}
        title={adjustModal ? `Adjust Stock — ${adjustModal.SKU}` : 'Adjust Stock'}
        subtitle={
          adjustModal
            ? `${adjustModal.ProductName} (${[adjustModal.Size, adjustModal.Color].filter(Boolean).join('/')}) · Current: ${adjustModal.StockQty} pcs`
            : ''
        }
      >
        <form onSubmit={handleAdjustSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-obsidian">Change Type</label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {['Stock-In', 'Damaged', 'Adjustment'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setChangeType(t)}
                  className={`rounded-lg border py-2 text-xs font-semibold ${
                    changeType === t
                      ? 'border-obsidian bg-obsidian text-bone'
                      : 'border-linen bg-white text-obsidian'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-obsidian">
                {changeType === 'Adjustment' ? 'Delta (+ add / - remove)' : 'Quantity'} *
              </label>
              <input
                type="number"
                required
                step="1"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder={changeType === 'Adjustment' ? 'e.g. -2 or 5' : 'e.g. 12'}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-obsidian">Low-Stock Alert At</label>
              <input
                type="number"
                min="0"
                step="1"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-obsidian">Reason *</label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                changeType === 'Stock-In'
                  ? 'e.g. Bangkok shipment #BKK-12'
                  : changeType === 'Damaged'
                  ? 'e.g. Torn seam discovered during inspection'
                  : 'e.g. Physical stock count correction'
              }
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustModal(null)}
              className="rounded-lg border border-linen bg-white px-4 py-2 text-xs font-semibold text-obsidian"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-5 py-2 text-xs font-semibold text-bone disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Adjustment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="text-xs text-ink-muted">Loading inventory…</div>}>
      <InventoryContent />
    </Suspense>
  );
}
