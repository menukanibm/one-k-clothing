'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Printer, Info } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useAuth } from '@/components/providers/AuthProvider';
import { buildCsv, downloadCsv, formatDateTime, formatLKR } from '@/lib/format';
import { ROLES } from '@/lib/permissions';

export default function ReportsPage() {
  const { user } = useAuth();
  const isCashier = user?.RoleName === ROLES.CASHIER;

  const [period, setPeriod] = useState(isCashier ? 'daily' : 'monthly');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/reports?period=${period}`, { cache: 'no-store' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to load reports.');
      setData(d);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  function exportSalesCsv() {
    if (!data?.salesTrend?.length) return;
    const csv = buildCsv(
      ['Date (Asia/Colombo)', 'Orders', 'Online Revenue (LKR)', 'In-Store Revenue (LKR)', 'Total Revenue (LKR)'],
      data.salesTrend.map((r) => [r.date, r.orders, r.online, r.inStore, r.revenue])
    );
    downloadCsv(`onek-sales-${period}.csv`, csv);
  }

  function exportBestSellersCsv() {
    if (!data?.bestSellers?.length) return;
    const csv = buildCsv(
      ['Product', 'Category', 'Units Sold', 'Gross Revenue (LKR)', 'Est. Cost (current CostPrice)', 'Est. Profit (LKR)'],
      data.bestSellers.map((b) => [
        b.ProductName,
        b.CategoryName,
        b.UnitsSold,
        b.GrossRevenue,
        b.EstimatedCost,
        b.EstimatedProfit,
      ])
    );
    downloadCsv(`onek-bestsellers-${period}.csv`, csv);
  }

  const s = data?.summary || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
            Asia/Colombo · {data?.periodLabel || period}
          </p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-obsidian sm:text-3xl">
            {isCashier ? 'My Daily Sales' : 'Reports & Analytics'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          {!isCashier && (
            <div className="inline-flex rounded-lg border border-linen bg-white p-1 text-xs font-semibold">
              {[
                { val: 'daily', label: 'Daily' },
                { val: 'weekly', label: 'Weekly' },
                { val: 'monthly', label: 'Monthly' },
              ].map((p) => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => setPeriod(p.val)}
                  className={`rounded-md px-3 py-1.5 ${
                    period === p.val ? 'bg-obsidian text-bone' : 'text-ink-muted'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={exportSalesCsv}
            disabled={!data?.salesTrend?.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-linen bg-white px-3 py-2 text-xs font-semibold hover:bg-sand disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian px-3 py-2 text-xs font-semibold text-bone hover:bg-charcoal"
          >
            <Printer className="h-3.5 w-3.5" />
            Print View
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-linen bg-white p-12 text-center text-xs text-ink-muted">
          Generating reports…
        </div>
      ) : (
        <>
          {/* KPI Summary */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-linen bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Total Revenue
              </p>
              <p className="mt-1.5 text-xl font-bold text-obsidian tabular-nums">
                {formatLKR(s.totalRevenue)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {s.totalOrders || 0} order(s) · Avg {formatLKR(s.avgOrderValue)}
              </p>
            </div>
            <div className="rounded-xl border border-linen bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Channel Split
              </p>
              <p className="mt-1.5 text-sm font-bold text-obsidian tabular-nums">
                POS: {formatLKR(s.inStoreRevenue)}
              </p>
              <p className="text-xs text-ink-muted tabular-nums">
                Online: {formatLKR(s.onlineRevenue)}
              </p>
            </div>
            <div className="rounded-xl border border-linen bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Payment Mix
              </p>
              <p className="mt-1.5 text-sm font-bold text-obsidian tabular-nums">
                Cash: {formatLKR(s.cashRevenue)}
              </p>
              <p className="text-xs text-ink-muted tabular-nums">
                Card: {formatLKR(s.cardRevenue)}
              </p>
            </div>
            {data?.profitEstimate ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900">
                  Est. Gross Profit *
                </p>
                <p className="mt-1.5 text-xl font-bold text-amber-950 tabular-nums">
                  {formatLKR(data.profitEstimate.estimatedGrossProfit)}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-900/80">
                  Margin ~{data.profitEstimate.estimatedMarginPct}%
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-linen bg-white p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Discounts Given
                </p>
                <p className="mt-1.5 text-xl font-bold text-obsidian tabular-nums">
                  {formatLKR(s.totalDiscount)}
                </p>
              </div>
            )}
          </div>

          {data?.profitEstimate && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                <strong>Note on estimates:</strong> Profit and purchase figures are{' '}
                <strong>estimates based on current CostPrice</strong>, since historical cost at the time of each sale or stock-in is not stored in the schema.
              </p>
            </div>
          )}

          {/* Sales Trend Chart */}
          <section className="rounded-xl border border-linen bg-white p-5">
            <h2 className="text-sm font-semibold text-obsidian">
              Sales Trend ({data?.timeZone})
            </h2>
            {data?.salesTrend?.length > 0 ? (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.salesTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e6e1d7" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#66635e" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#66635e" />
                    <Tooltip formatter={(val) => formatLKR(val)} />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      name="Revenue"
                      stroke="#b45309"
                      fill="#fef3c7"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-12 text-center text-xs text-ink-muted">
                No completed sales in this period yet.
              </p>
            )}
          </section>

          {/* Manager / Admin: Best Sellers & Stock by Category */}
          {data?.bestSellers && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <section className="rounded-xl border border-linen bg-white p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-obsidian">
                    Best Sellers (Est. Profit)
                  </h2>
                  <button
                    type="button"
                    onClick={exportBestSellersCsv}
                    className="text-xs font-semibold text-accent hover:underline no-print"
                  >
                    CSV
                  </button>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-sand/60 text-ink-muted uppercase tracking-wider">
                      <tr>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2 text-right">Units</th>
                        <th className="px-3 py-2 text-right">Revenue</th>
                        <th className="px-3 py-2 text-right">Est. Profit *</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-linen/70">
                      {data.bestSellers.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-6 text-center text-ink-muted">
                            No sales data.
                          </td>
                        </tr>
                      ) : (
                        data.bestSellers.slice(0, 10).map((b) => (
                          <tr key={b.ProductID}>
                            <td className="px-3 py-2 font-medium text-obsidian">{b.ProductName}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{b.UnitsSold}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{formatLKR(b.GrossRevenue)}</td>
                            <td className="px-3 py-2 text-right font-semibold text-emerald-700 tabular-nums">
                              {formatLKR(b.EstimatedProfit)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-xl border border-linen bg-white p-5">
                <h2 className="text-sm font-semibold text-obsidian">
                  Current Stock Valuation by Category
                </h2>
                {data.stockByCategory?.length > 0 ? (
                  <div className="mt-4 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.stockByCategory}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e6e1d7" />
                        <XAxis dataKey="CategoryName" tick={{ fontSize: 10 }} stroke="#66635e" />
                        <YAxis tick={{ fontSize: 10 }} stroke="#66635e" />
                        <Tooltip formatter={(val) => formatLKR(val)} />
                        <Bar dataKey="StockRetailValue" name="Retail Value" fill="#111110" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="EstimatedStockCost" name="Est. Cost *" fill="#b45309" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-12 text-center text-xs text-ink-muted">No stock data.</p>
                )}
              </section>
            </div>
          )}

          {/* Cashier Summaries (Supervisor, Manager, Admin) */}
          {data?.cashierSummaries && (
            <section className="rounded-xl border border-linen bg-white overflow-hidden">
              <div className="border-b border-linen px-5 py-3.5">
                <h2 className="text-sm font-semibold text-obsidian">
                  Cashier Summary
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-2.5">Cashier</th>
                      <th className="px-4 py-2.5 text-right">Bills</th>
                      <th className="px-4 py-2.5 text-right">Cash</th>
                      <th className="px-4 py-2.5 text-right">Card</th>
                      <th className="px-4 py-2.5 text-right">Discounts</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-linen/70">
                    {data.cashierSummaries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-ink-muted">
                          No cashier sales recorded in this period.
                        </td>
                      </tr>
                    ) : (
                      data.cashierSummaries.map((c) => (
                        <tr key={c.cashierId}>
                          <td className="px-4 py-2.5 font-semibold text-obsidian">{c.cashierName}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{c.orderCount}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatLKR(c.cashSales)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatLKR(c.cardSales)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatLKR(c.totalDiscounts)}</td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums">{formatLKR(c.totalSales)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Purchases Estimate (from Stock-In logs) */}
          {data?.purchases && (
            <section className="rounded-xl border border-linen bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linen px-5 py-3.5">
                <h2 className="text-sm font-semibold text-obsidian">
                  Estimated Purchases from Stock-In Logs *
                </h2>
                <span className="text-xs font-bold text-accent tabular-nums">
                  {data.purchases.totalUnitsIn} units · ~{formatLKR(data.purchases.totalEstimatedCost)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Product / SKU</th>
                      <th className="px-4 py-2.5 text-right">Units In</th>
                      <th className="px-4 py-2.5 text-right">Current Cost</th>
                      <th className="px-4 py-2.5 text-right">Est. Total *</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-linen/70">
                    {data.purchases.entries.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-ink-muted">
                          No Stock-In entries in this period.
                        </td>
                      </tr>
                    ) : (
                      data.purchases.entries.slice(0, 25).map((p, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2.5 text-ink-muted">{formatDateTime(p.LogDate)}</td>
                          <td className="px-4 py-2.5">
                            <span className="font-medium text-obsidian">{p.ProductName}</span>{' '}
                            <span className="font-mono text-[10px] text-ink-muted">[{p.SKU}]</span>
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{p.UnitsIn}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatLKR(p.CurrentCostPrice)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                            {formatLKR(p.EstimatedPurchaseCost)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Cashier's Own Daily Bills */}
          {data?.ownOrders && (
            <section className="rounded-xl border border-linen bg-white overflow-hidden">
              <div className="border-b border-linen px-5 py-3.5">
                <h2 className="text-sm font-semibold text-obsidian">My Bills Today</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-2.5">Invoice</th>
                      <th className="px-4 py-2.5">Time</th>
                      <th className="px-4 py-2.5">Payment</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-linen/70">
                    {data.ownOrders.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-ink-muted">
                          No sales recorded today yet.
                        </td>
                      </tr>
                    ) : (
                      data.ownOrders.map((o) => (
                        <tr key={o.OrderID}>
                          <td className="px-4 py-2.5 font-mono font-bold">
                            #OK-{String(o.OrderID).padStart(5, '0')}
                          </td>
                          <td className="px-4 py-2.5 text-ink-muted">{formatDateTime(o.OrderDate)}</td>
                          <td className="px-4 py-2.5">{o.PaymentMethod}</td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                            {formatLKR(o.TotalAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
