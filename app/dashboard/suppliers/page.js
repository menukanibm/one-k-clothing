'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Loader2, Truck } from 'lucide-react';
import { useToast } from '@/components/ui/ToastProvider';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';

export default function SuppliersPage() {
  const toast = useToast();
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [form, setForm] = useState({
    supplierName: '',
    contactPerson: '',
    phone: '',
    email: '',
    country: 'Thailand',
  });

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await fetch(`/api/suppliers${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Access denied or failed to load suppliers.');
      setSuppliers(data.suppliers || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  function openCreate() {
    setEditing(null);
    setForm({ supplierName: '', contactPerson: '', phone: '', email: '', country: 'Thailand' });
    setModalOpen(true);
  }

  function openEdit(s) {
    setEditing(s);
    setForm({
      supplierName: s.SupplierName || '',
      contactPerson: s.ContactPerson || '',
      phone: s.Phone || '',
      email: s.Email || '',
      country: s.Country || 'Thailand',
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/suppliers/${editing.SupplierID}` : '/api/suppliers';
      const res = await fetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Save failed', data.error);
        return;
      }
      toast.success(editing ? 'Supplier updated' : 'Supplier added');
      setModalOpen(false);
      loadSuppliers();
    } catch {
      toast.error('Network error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const res = await fetch(`/api/suppliers/${deleteTarget.SupplierID}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      toast.error('Cannot delete', data.error);
    } else {
      toast.success('Supplier removed');
      loadSuppliers();
    }
    setDeleteTarget(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-obsidian">
            Suppliers
          </h1>
          <p className="text-xs text-ink-muted">
            Manage Bangkok, Thailand and partner sourcing contacts.
          </p>
        </div>
        {!error && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone hover:bg-charcoal"
          >
            <Plus className="h-4 w-4" />
            Add Supplier
          </button>
        )}
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : (
        <>
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplier name, contact, or country…"
              className="w-full rounded-lg border border-linen bg-white py-2 pl-9 pr-3 text-xs"
            />
          </div>

          {loading ? (
            <div className="rounded-xl border border-linen bg-white p-10 text-center text-xs text-ink-muted">
              Loading suppliers…
            </div>
          ) : suppliers.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No suppliers yet"
              description="Add your Bangkok wholesale partners to link them to imported products."
              action={
                <button
                  type="button"
                  onClick={openCreate}
                  className="rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone"
                >
                  Add Supplier
                </button>
              }
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-linen bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3">Country</th>
                      <th className="px-4 py-3 text-right">Products</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-linen/70">
                    {suppliers.map((s) => (
                      <tr key={s.SupplierID} className="hover:bg-bone/50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-obsidian">{s.SupplierName}</p>
                          <p className="text-[11px] text-ink-muted">{s.Email || 'No email'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-obsidian">{s.ContactPerson || '—'}</p>
                          <p className="text-[11px] text-ink-muted">{s.Phone || '—'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone="neutral">{s.Country}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {s.ProductCount}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              className="rounded-md p-1.5 text-obsidian hover:bg-sand"
                              aria-label="Edit supplier"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              className="rounded-md p-1.5 text-red-700 hover:bg-red-50"
                              aria-label="Delete supplier"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Supplier' : 'Add Supplier'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-obsidian">Supplier Name *</label>
            <input
              required
              value={form.supplierName}
              onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-obsidian">Contact Person</label>
              <input
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-obsidian">Country</label>
              <input
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-obsidian">Phone</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-obsidian">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-linen bg-white px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-5 py-2 text-xs font-semibold text-bone disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Supplier
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.SupplierName}?`}
        description="Suppliers linked to existing products cannot be deleted."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
