'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  PackageX,
  RotateCcw,
  ScanBarcode,
  ShoppingBag,
  ShoppingCart,
} from 'lucide-react';
import { Badge, orderStatusTone, Skeleton } from '@/components/ui/Feedback';
import { formatDateTime, formatLKR } from '@/lib/format';
import { useAuth } from '@/components/providers/AuthProvider';

export default function DashboardOverviewPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/reports?scope=overview', { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Failed to load overview.');
        return d;
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const ov = data?.overview || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
            Asia/Colombo · {ov.todayDate || 'Today'}
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian">
            Welcome, {user?.FullName?.split(' ')[0]}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/pos"
            className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone hover:bg-charcoal"
          >
            <ScanBarcode className="h-4 w-4" />
            Open POS Terminal
          </Link>
          <Link
            href="/dashboard/reports"
            className="inline-flex items-center gap-2 rounded-lg border border-linen bg-white px-4 py-2 text-xs font-semibold text-obsidian hover:bg-sand"
          >
            View Reports
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-linen bg-white p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {user?.RoleName === 'Cashier' ? "My Today's Sales" : "Today's Sales"}
            </span>
            <Banknote className="h-4 w-4 text-accent" />
          </div>
          <p className="mt-2 text-2xl font-bold text-obsidian tabular-nums">
            {formatLKR(ov.todaySales)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {ov.todayOrders || 0} completed/active order(s)
          </p>
        </div>

        <Link
          href="/dashboard/orders"
          className="rounded-xl border border-linen bg-white p-5 transition-colors hover:border-obsidian/40"
        >
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Open Online Orders
            </span>
            <ShoppingCart className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-obsidian tabular-nums">
            {ov.openOnlineOrders || 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Pending or Processing</p>
        </Link>

        <Link
          href="/dashboard/inventory?filter=alert"
          className="rounded-xl border border-linen bg-white p-5 transition-colors hover:border-obsidian/40"
        >
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Stock Alerts
            </span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-2xl font-bold text-amber-700 tabular-nums">
              {ov.lowStockCount || 0}
            </span>
            <span className="text-xs text-ink-muted">low</span>
            <span className="text-2xl font-bold text-red-700 tabular-nums">
              {ov.outOfStockCount || 0}
            </span>
            <span className="text-xs text-ink-muted">out</span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            {ov.totalStockUnits || 0} total units on hand
          </p>
        </Link>

        <Link
          href="/dashboard/returns"
          className="rounded-xl border border-linen bg-white p-5 transition-colors hover:border-obsidian/40"
        >
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Pending Exchanges
            </span>
            <RotateCcw className="h-4 w-4 text-accent" />
          </div>
          <p className="mt-2 text-2xl font-bold text-obsidian tabular-nums">
            {ov.pendingReturns || 0}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Awaiting supervisor review</p>
        </Link>
      </div>

      {/* Tables */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Recent Orders */}
        <section className="overflow-hidden rounded-xl border border-linen bg-white">
          <div className="flex items-center justify-between border-b border-linen px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-obsidian">
              <ShoppingBag className="h-4 w-4 text-accent" />
              Recent Orders
            </h2>
            <Link href="/dashboard/orders" className="text-xs font-semibold text-accent hover:underline">
              All orders
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-sand/60 text-ink-muted uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-2.5">Order</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linen/70">
                {(data?.recentOrders || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-ink-muted">
                      No orders recorded yet.
                    </td>
                  </tr>
                ) : (
                  (data?.recentOrders || []).map((o) => (
                    <tr key={o.OrderID} className="hover:bg-bone/60">
                      <td className="px-4 py-2.5">
                        <p className="font-mono font-semibold text-obsidian">
                          #OK-{String(o.OrderID).padStart(5, '0')}
                        </p>
                        <p className="text-[11px] text-ink-muted">{formatDateTime(o.OrderDate)}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-obsidian">{o.OrderType}</span>
                        <p className="text-[11px] text-ink-muted">
                          {o.CustomerName || o.CashierName || 'Walk-in'}
                        </p>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={orderStatusTone(o.OrderStatus)}>{o.OrderStatus}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-obsidian tabular-nums">
                        {formatLKR(o.TotalAmount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Low Stock Alerts */}
        <section className="overflow-hidden rounded-xl border border-linen bg-white">
          <div className="flex items-center justify-between border-b border-linen px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-obsidian">
              <PackageX className="h-4 w-4 text-red-600" />
              Low & Out-of-Stock Alerts
            </h2>
            <Link href="/dashboard/inventory" className="text-xs font-semibold text-accent hover:underline">
              Manage stock
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-sand/60 text-ink-muted uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-2.5">Product / Variant</th>
                  <th className="px-4 py-2.5">SKU</th>
                  <th className="px-4 py-2.5 text-right">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linen/70">
                {(data?.lowStockAlerts || []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-ink-muted">
                      All variants are comfortably stocked.
                    </td>
                  </tr>
                ) : (
                  (data?.lowStockAlerts || []).map((v) => (
                    <tr key={v.VariantID} className="hover:bg-bone/60">
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-obsidian">{v.ProductName}</p>
                        <p className="text-[11px] text-ink-muted">
                          {[v.Size, v.Color].filter(Boolean).join(' / ') || 'Standard'}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink-muted">{v.SKU}</td>
                      <td className="px-4 py-2.5 text-right">
                        <Badge tone={v.StockQty === 0 ? 'danger' : 'warning'}>
                          {v.StockQty === 0 ? 'Out' : `${v.StockQty} / ${v.LowStockThreshold}`}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
