'use client';

import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { ROLES } from '@/lib/permissions';

export default function SettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setForm(d.settings || {}));
  }, []);

  if (user?.RoleName !== ROLES.ADMIN) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        Only Admin users can modify store settings and discount limits.
      </div>
    );
  }

  if (!form) {
    return <div className="text-xs text-ink-muted">Loading settings…</div>;
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Failed to save', data.error);
        return;
      }
      setForm(data.settings);
      toast.success('Settings saved', 'Storefront footer, receipts, and POS limits updated.');
    } catch {
      toast.error('Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-obsidian">
          Store Settings
        </h1>
        <p className="text-xs text-ink-muted">
          Configure Kurunegala boutique contact details, receipt text, Bangkok story, and role-based POS discount limits.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-xl border border-linen bg-white p-5 sm:p-6"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-obsidian">Store Name</label>
            <input
              required
              value={form.StoreName || ''}
              onChange={(e) => setForm({ ...form, StoreName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-obsidian">Tagline</label>
            <input
              value={form.Tagline || ''}
              onChange={(e) => setForm({ ...form, Tagline: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-obsidian">Kurunegala Address</label>
            <input
              required
              value={form.Address || ''}
              onChange={(e) => setForm({ ...form, Address: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-obsidian">Phone</label>
            <input
              value={form.Phone || ''}
              onChange={(e) => setForm({ ...form, Phone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-obsidian">Email</label>
            <input
              type="email"
              value={form.Email || ''}
              onChange={(e) => setForm({ ...form, Email: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-obsidian">Opening Hours</label>
            <input
              value={form.OpeningHours || ''}
              onChange={(e) => setForm({ ...form, OpeningHours: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-obsidian">
              &ldquo;Imported from Bangkok&rdquo; Story
            </label>
            <textarea
              rows={3}
              value={form.BangkokStory || ''}
              onChange={(e) => setForm({ ...form, BangkokStory: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-obsidian">
              80 mm Receipt Footer Message
            </label>
            <input
              value={form.ReceiptFooter || ''}
              onChange={(e) => setForm({ ...form, ReceiptFooter: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="border-t border-linen pt-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-obsidian">
            POS Discount Limits (%)
          </h2>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Admin and Manager roles can apply any valid discount up to 100%. Limits below are enforced server-side.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-obsidian">
                Supervisor Max Discount (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.SupervisorMaxDiscountPct ?? 20}
                onChange={(e) =>
                  setForm({ ...form, SupervisorMaxDiscountPct: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-obsidian">
                Cashier Max Discount (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.CashierMaxDiscountPct ?? 10}
                onChange={(e) =>
                  setForm({ ...form, CashierMaxDiscountPct: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-linen bg-bone px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-linen pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-5 py-2.5 text-xs font-semibold text-bone hover:bg-charcoal disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
}
