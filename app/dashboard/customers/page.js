'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, Search } from 'lucide-react';
import { Badge, orderStatusTone } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { formatDate, formatDateTime, formatLKR } from '@/lib/format';

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [historyCustomer, setHistoryCustomer] = useState(null);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ customersOnly: 'true' });
      if (search.trim()) qs.set('search', search.trim());
      const res = await fetch(`/api/users?${qs.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        setCustomers(d.users || []);
      }
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  async function viewHistory(customer) {
    setHistoryCustomer(customer);
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/orders?customerId=${customer.UserID}&limit=50`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const d = await res.json();
        setHistoryOrders(d.orders || []);
      }
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-obsidian">
          Customers
        </h1>
        <p className="text-xs text-ink-muted">
          Registered shoppers with lifetime spend and purchase history.
        </p>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, or phone…"
          className="w-full rounded-lg border border-linen bg-white py-2 pl-9 pr-3 text-xs"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-linen bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3 text-right">Orders</th>
                <th className="px-4 py-3 text-right">Total Spent</th>
                <th className="px-4 py-3 text-right">History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linen/70">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                    Loading customers…
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                    No customers found.
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.UserID} className="hover:bg-bone/50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-obsidian">{c.FullName}</p>
                      <p className="text-[11px] text-ink-muted">{c.Email}</p>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{c.Phone || '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">{formatDate(c.CreatedAt)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {c.OrderCount}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-obsidian tabular-nums">
                      {formatLKR(c.TotalSpent)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => viewHistory(c)}
                        className="inline-flex items-center gap-1 rounded-md border border-linen bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-sand"
                      >
                        <History className="h-3 w-3" />
                        Orders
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
        open={Boolean(historyCustomer)}
        onClose={() => setHistoryCustomer(null)}
        title={historyCustomer ? `${historyCustomer.FullName} — Purchase History` : 'Orders'}
        subtitle={historyCustomer?.Email}
        maxWidth="max-w-xl"
      >
        {historyLoading ? (
          <p className="py-6 text-center text-xs text-ink-muted">Loading orders…</p>
        ) : historyOrders.length === 0 ? (
          <p className="py-6 text-center text-xs text-ink-muted">No orders yet for this customer.</p>
        ) : (
          <div className="divide-y divide-linen">
            {historyOrders.map((o) => (
              <div key={o.OrderID} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <p className="font-mono font-bold text-obsidian">
                    #OK-{String(o.OrderID).padStart(5, '0')} · {o.OrderType}
                  </p>
                  <p className="text-ink-muted">{formatDateTime(o.OrderDate)} · {o.PaymentMethod}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={orderStatusTone(o.OrderStatus)}>{o.OrderStatus}</Badge>
                  <span className="font-bold tabular-nums">{formatLKR(o.TotalAmount)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
