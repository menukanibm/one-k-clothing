'use client';

import { useCallback, useEffect, useState } from 'react';
import { Printer, Search } from 'lucide-react';
import { useToast } from '@/components/ui/ToastProvider';
import { Badge, orderStatusTone } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import {
  ThermalReceipt,
  triggerReceiptPrint,
} from '@/components/dashboard/ThermalReceipt';
import { formatDateTime, formatLKR } from '@/lib/format';

export default function DashboardOrdersPage() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [orderType, setOrderType] = useState('Online');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (orderType) qs.set('orderType', orderType);
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());

      const [oRes, sRes] = await Promise.all([
        fetch(`/api/orders?${qs.toString()}`, { cache: 'no-store' }),
        fetch('/api/settings'),
      ]);
      if (oRes.ok) {
        const d = await oRes.json();
        setOrders(d.orders || []);
      }
      if (sRes.ok) {
        const sd = await sRes.json();
        setSettings(sd.settings || {});
      }
    } finally {
      setLoading(false);
    }
  }, [orderType, statusFilter, search]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function updateStatus(orderId, newStatus) {
    setUpdatingId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderStatus: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Update failed', data.error);
        return;
      }
      toast.success(
        `Order #OK-${String(orderId).padStart(5, '0')} → ${newStatus}`,
        data.order.stockRestoredNow ? 'Stock has been restored to inventory.' : undefined
      );
      setCancelTarget(null);
      loadOrders();
    } catch {
      toast.error('Network error');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-obsidian">
          Orders Management
        </h1>
        <p className="text-xs text-ink-muted">
          Track and fulfill online orders or review in-store POS bills. Cancelling restores stock automatically once.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-linen bg-white p-1 text-xs font-semibold">
          {[
            { val: 'Online', label: 'Online' },
            { val: 'In-Store', label: 'In-Store POS' },
            { val: '', label: 'All' },
          ].map((t) => (
            <button
              key={t.label}
              type="button"
              onClick={() => setOrderType(t.val)}
              className={`rounded-md px-3 py-1.5 ${
                orderType === t.val ? 'bg-obsidian text-bone' : 'text-ink-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-linen bg-white px-3 py-2 text-xs font-medium"
        >
          <option value="">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Processing">Processing</option>
          <option value="Completed">Completed</option>
          <option value="Cancelled">Cancelled</option>
        </select>

        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Order #, customer, or phone…"
            className="w-full rounded-lg border border-linen bg-white py-2 pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-linen bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer / Delivery</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linen/70">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-ink-muted">
                    Loading orders…
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-ink-muted">
                    No orders match your filters.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.OrderID} className="hover:bg-bone/50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-mono font-bold text-obsidian">
                        #OK-{String(o.OrderID).padStart(5, '0')}
                      </p>
                      <p className="text-[11px] text-ink-muted">{formatDateTime(o.OrderDate)}</p>
                      <Badge tone="neutral" className="mt-1">{o.OrderType}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-obsidian">
                        {o.CustomerName || 'Walk-in Customer'}
                      </p>
                      {o.DeliveryPhone && (
                        <p className="text-[11px] text-ink-muted">{o.DeliveryPhone}</p>
                      )}
                      {o.DeliveryAddress && (
                        <p className="max-w-[220px] truncate text-[11px] text-ink-muted">
                          {o.DeliveryAddress}{o.DeliveryCity ? `, ${o.DeliveryCity}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-muted tabular-nums">
                      {o.ItemCount || 0} pcs
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{o.PaymentMethod}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-obsidian tabular-nums">
                      {formatLKR(o.TotalAmount)}
                    </td>
                    <td className="px-4 py-3">
                      {o.OrderStatus === 'Cancelled' ? (
                        <Badge tone="danger">Cancelled</Badge>
                      ) : (
                        <select
                          aria-label={`Order status for ${o.OrderID}`}
                          disabled={updatingId === o.OrderID}
                          value={o.OrderStatus}
                          onChange={(e) => {
                            const next = e.target.value;
                            if (next === 'Cancelled') {
                              setCancelTarget(o);
                            } else {
                              updateStatus(o.OrderID, next);
                            }
                          }}
                          className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                            orderStatusTone(o.OrderStatus) === 'success'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : orderStatusTone(o.OrderStatus) === 'warning'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-sky-200 bg-sky-50 text-sky-800'
                          }`}
                        >
                          <option value="Pending">Pending</option>
                          <option value="Processing">Processing</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(o)}
                        className="inline-flex items-center gap-1 rounded-md border border-linen bg-white px-2.5 py-1 text-[11px] font-semibold text-obsidian hover:bg-sand"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Print
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(selectedReceipt)}
        onClose={() => setSelectedReceipt(null)}
        title="Order Receipt"
        maxWidth="max-w-sm"
      >
        <ThermalReceipt receipt={selectedReceipt} store={settings} />
        <div className="mt-4 flex gap-2 no-print">
          <button
            type="button"
            onClick={() => triggerReceiptPrint(selectedReceipt, settings)}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-obsidian py-2.5 text-xs font-semibold text-bone"
          >
            <Printer className="h-4 w-4" />
            Print 80 mm
          </button>
          <button
            type="button"
            onClick={() => setSelectedReceipt(null)}
            className="rounded-lg border border-linen bg-white px-4 py-2.5 text-xs font-semibold"
          >
            Close
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`Cancel order #OK-${String(cancelTarget?.OrderID || '').padStart(5, '0')}?`}
        description="This will mark the order as Cancelled and automatically restore all purchased item quantities back into inventory exactly once."
        confirmLabel="Cancel Order & Restore Stock"
        loading={updatingId === cancelTarget?.OrderID}
        onConfirm={() => updateStatus(cancelTarget.OrderID, 'Cancelled')}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
