'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Ban,
  Trash2,
  Loader2,
  Shirt,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { canSeeCostPrice, hasPermission } from '@/lib/permissions';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { ProductMediaManager } from '@/components/ui/ProductMediaManager';
import { formatLKR } from '@/lib/format';

const EMPTY_VARIANT = () => ({
  size: 'M',
  color: '',
  sku: '',
  stockQty: 10,
  lowStockThreshold: 5,
});

export default function DashboardProductsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = hasPermission(user?.RoleName, 'MANAGE_PRODUCTS');
  const showCost = canSeeCostPrice(user?.RoleName);

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState(null);

  const [form, setForm] = useState({
    productName: '',
    categoryId: '',
    supplierId: '',
    description: '',
    costPrice: '',
    sellingPrice: '',
    imageUrl: '',
    media: [],
    isActive: true,
    variants: [EMPTY_VARIANT()],
  });

  const variantColors = useMemo(
    () =>
      Array.from(
        new Set(
          (form.variants || [])
            .map((v) => String(v.color || '').trim())
            .filter(Boolean)
        )
      ),
    [form.variants]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: '100',
        includeInactive: includeInactive ? 'true' : 'false',
      });
      if (search.trim()) qs.set('search', search.trim());

      const requests = [
        fetch(`/api/products?${qs.toString()}`, { cache: 'no-store' }),
        fetch('/api/categories'),
      ];
      if (canManage) requests.push(fetch('/api/suppliers'));

      const responses = await Promise.all(requests);
      const pd = await responses[0].json();
      const cd = await responses[1].json();
      setProducts(pd.products || []);
      setCategories(cd.categories || []);
      if (responses[2]?.ok) {
        const sd = await responses[2].json();
        setSuppliers(sd.suppliers || []);
      }
    } finally {
      setLoading(false);
    }
  }, [search, includeInactive, canManage]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setMediaUploading(false);
    setForm({
      productName: '',
      categoryId: categories[0]?.CategoryID ? String(categories[0].CategoryID) : '',
      supplierId: '',
      description: '',
      costPrice: '',
      sellingPrice: '',
      imageUrl: '',
      media: [],
      isActive: true,
      variants: [EMPTY_VARIANT()],
    });
    setModalOpen(true);
  }

  async function openEdit(product) {
    setEditing(product);
    setMediaUploading(false);
    setLoadingEdit(true);

    // Seed initial modal state quickly with legacy ImageUrl fallback
    const initialMedia = product.ImageUrl
      ? [{ MediaId: null, MediaType: 'image', MediaUrl: product.ImageUrl, ColorName: '' }]
      : [];

    setForm({
      productName: product.ProductName || '',
      categoryId: String(product.CategoryID || ''),
      supplierId: product.SupplierID ? String(product.SupplierID) : '',
      description: product.Description || '',
      costPrice: product.CostPrice !== undefined ? String(product.CostPrice) : '',
      sellingPrice: String(product.SellingPrice || ''),
      imageUrl: product.ImageUrl || '',
      media: initialMedia,
      isActive: Boolean(product.IsActive),
      variants:
        (product.variants || []).length > 0
          ? product.variants.map((v) => ({
              variantId: v.VariantID,
              size: v.Size || '',
              color: v.Color || '',
              sku: v.SKU || '',
              stockQty: v.StockQty,
              lowStockThreshold: v.LowStockThreshold,
            }))
          : [EMPTY_VARIANT()],
    });
    setModalOpen(true);

    try {
      const res = await fetch(`/api/products/${product.ProductID}`, { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        const full = d.product;
        if (full) {
          setEditing(full);
          setForm((prev) => ({
            ...prev,
            media: Array.isArray(full.media)
              ? full.media.map((m) => ({
                  MediaId: m.MediaId ?? null,
                  MediaType: m.MediaType,
                  MediaUrl: m.MediaUrl,
                  ColorName: m.ColorName || '',
                }))
              : initialMedia,
          }));
        }
      }
    } finally {
      setLoadingEdit(false);
    }
  }

  function updateVariantField(idx, field, val) {
    setForm((prev) => {
      const next = [...prev.variants];
      next[idx] = { ...next[idx], [field]: val };
      return { ...prev, variants: next };
    });
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/products/${editing.ProductID}` : '/api/products';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          categoryId: Number(form.categoryId),
          supplierId: form.supplierId ? Number(form.supplierId) : null,
          costPrice: Number(form.costPrice),
          sellingPrice: Number(form.sellingPrice),
          media: (form.media || []).map((m, idx) => ({
            mediaType: m.MediaType,
            mediaUrl: m.MediaUrl,
            colorName: m.ColorName || null,
            sortOrder: idx,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Save failed', data.error || 'Please check your input.');
        return;
      }
      toast.success(editing ? 'Product updated' : 'Product created');
      setModalOpen(false);
      loadData();
    } catch {
      toast.error('Network error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return;
    try {
      const res = await fetch(`/api/products/${deactivateTarget.ProductID}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Failed', data.error);
        return;
      }
      toast.success('Product deactivated');
      setDeactivateTarget(null);
      loadData();
    } catch {
      toast.error('Network error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-obsidian">
            Products & Variants
          </h1>
          <p className="text-xs text-ink-muted">
            {canManage
              ? 'Manage catalog items, pricing, unique SKUs, and Cloudinary product imagery.'
              : 'Read-only catalog view for your role.'}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone hover:bg-charcoal"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, category, or SKU…"
            className="w-full rounded-lg border border-linen bg-white py-2 pl-9 pr-3 text-xs focus:border-obsidian focus:outline-none"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-ink-muted">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="rounded border-linen"
          />
          Show deactivated
        </label>
      </div>

      {loading ? (
        <div className="rounded-xl border border-linen bg-white p-10 text-center text-xs text-ink-muted">
          Loading products…
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon={Shirt}
          title="No products found"
          description="Add your first Bangkok-imported product to start selling online and via POS."
          action={
            canManage && (
              <button
                type="button"
                onClick={openCreate}
                className="rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone"
              >
                Add Product
              </button>
            )
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-linen bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  {showCost && <th className="px-4 py-3 text-right">Cost</th>}
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3">Status</th>
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-linen/70">
                {products.map((p) => (
                  <tr key={p.ProductID} className="hover:bg-bone/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-9 shrink-0 overflow-hidden rounded bg-sand">
                          {p.ImageUrl && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={p.ImageUrl}
                              alt={p.ProductName}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-obsidian">{p.ProductName}</p>
                          <p className="text-[11px] text-ink-muted">
                            {p.VariantCount} variant(s)
                            {showCost && p.SupplierName ? ` · ${p.SupplierName}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{p.CategoryName}</td>
                    {showCost && (
                      <td className="px-4 py-3 text-right tabular-nums text-ink-muted">
                        {formatLKR(p.CostPrice)}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right font-semibold text-obsidian tabular-nums">
                      {formatLKR(p.SellingPrice)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Badge
                        tone={
                          Number(p.TotalStock) === 0
                            ? 'danger'
                            : Number(p.LowStockCount) > 0
                            ? 'warning'
                            : 'success'
                        }
                      >
                        {p.TotalStock} pcs
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={p.IsActive ? 'success' : 'neutral'}>
                        {p.IsActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label={`Edit ${p.ProductName}`}
                            className="rounded-md p-1.5 text-obsidian hover:bg-sand"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {p.IsActive && (
                            <button
                              type="button"
                              onClick={() => setDeactivateTarget(p)}
                              aria-label={`Deactivate ${p.ProductName}`}
                              className="rounded-md p-1.5 text-red-700 hover:bg-red-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Product Create/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          if (!mediaUploading && !saving) setModalOpen(false);
        }}
        title={editing ? `Edit: ${editing.ProductName}` : 'Add New Product'}
        subtitle="Upload multiple images (≤ 5 MB) and videos (≤ 50 MB, max 2) to Cloudinary."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-obsidian">Product Name *</label>
              <input
                type="text"
                required
                value={form.productName}
                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm focus:border-obsidian focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian">Category *</label>
              <select
                required
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              >
                <option value="">Select category…</option>
                {categories.map((c) => (
                  <option key={c.CategoryID} value={c.CategoryID}>
                    {c.CategoryName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian">Supplier (Bangkok)</label>
              <select
                value={form.supplierId}
                onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              >
                <option value="">None / Unassigned</option>
                {suppliers.map((s) => (
                  <option key={s.SupplierID} value={s.SupplierID}>
                    {s.SupplierName} ({s.Country})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian">Cost Price (LKR) *</label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={form.costPrice}
                onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-obsidian">Selling Price (LKR) *</label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-obsidian">Description</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-obsidian mb-1">
                Product Media (Images &amp; Videos)
              </label>
              {loadingEdit ? (
                <div className="rounded-xl border border-linen bg-white p-6 text-center text-xs text-ink-muted">
                  Loading product media…
                </div>
              ) : (
                <ProductMediaManager
                  items={form.media}
                  onChange={(updater) =>
                    setForm((prev) => ({
                      ...prev,
                      media: typeof updater === 'function' ? updater(prev.media) : updater,
                    }))
                  }
                  variantColors={variantColors}
                  onUploadingChange={setMediaUploading}
                  disabled={saving}
                />
              )}
            </div>
          </div>

          {editing && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-obsidian">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Product is active (visible in storefront & POS)
            </label>
          )}

          {/* Variants */}
          <div className="border-t border-linen pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-obsidian">
                Variants (Size / Color / SKU)
              </h3>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    variants: [...prev.variants, EMPTY_VARIANT()],
                  }))
                }
                className="inline-flex items-center gap-1 rounded-md border border-linen bg-white px-2.5 py-1 text-[11px] font-semibold text-obsidian hover:bg-sand"
              >
                <Plus className="h-3 w-3" />
                Add Variant
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {form.variants.map((v, idx) => (
                <div
                  key={v.variantId || idx}
                  className="grid grid-cols-12 items-center gap-2 rounded-lg border border-linen bg-white p-2"
                >
                  <input
                    placeholder="Size"
                    value={v.size}
                    onChange={(e) => updateVariantField(idx, 'size', e.target.value)}
                    className="col-span-2 rounded border border-linen px-2 py-1.5 text-xs"
                  />
                  <input
                    placeholder="Color"
                    value={v.color}
                    onChange={(e) => updateVariantField(idx, 'color', e.target.value)}
                    className="col-span-3 rounded border border-linen px-2 py-1.5 text-xs"
                  />
                  <input
                    placeholder="UNIQUE-SKU *"
                    required
                    value={v.sku}
                    onChange={(e) => updateVariantField(idx, 'sku', e.target.value)}
                    className="col-span-3 rounded border border-linen px-2 py-1.5 font-mono text-xs uppercase"
                  />
                  {!v.variantId ? (
                    <input
                      type="number"
                      min="0"
                      placeholder="Qty"
                      title="Initial stock quantity"
                      value={v.stockQty}
                      onChange={(e) => updateVariantField(idx, 'stockQty', e.target.value)}
                      className="col-span-2 rounded border border-linen px-2 py-1.5 text-xs"
                    />
                  ) : (
                    <span
                      title="Use Inventory screen to adjust existing stock"
                      className="col-span-2 rounded bg-sand px-2 py-1.5 text-center text-[11px] font-semibold text-ink-muted"
                    >
                      {v.stockQty} pcs
                    </span>
                  )}
                  <input
                    type="number"
                    min="0"
                    placeholder="Min"
                    title="Low stock alert threshold"
                    value={v.lowStockThreshold}
                    onChange={(e) => updateVariantField(idx, 'lowStockThreshold', e.target.value)}
                    className="col-span-1 rounded border border-linen px-1.5 py-1.5 text-xs"
                  />
                  <div className="col-span-1 text-right">
                    {!v.variantId && form.variants.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            variants: prev.variants.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-ink-muted">
              Columns: Size · Color · Unique SKU · Initial Qty (use Inventory screen to adjust existing stock) · Low-Stock Alert
            </p>
          </div>

          <div className="flex justify-end gap-2 border-t border-linen pt-4">
            <button
              type="button"
              disabled={saving || mediaUploading}
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-linen bg-white px-4 py-2 text-xs font-semibold text-obsidian disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || mediaUploading || loadingEdit}
              className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-5 py-2 text-xs font-semibold text-bone hover:bg-charcoal disabled:opacity-50"
            >
              {(saving || mediaUploading) && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mediaUploading
                ? 'Uploading Media…'
                : editing
                ? 'Save Changes'
                : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Deactivate product?"
        description={`"${deactivateTarget?.ProductName}" will be hidden from the storefront and POS, while preserving all historical orders and logs.`}
        confirmLabel="Deactivate"
        onConfirm={confirmDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
