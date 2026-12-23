'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Filter, Search, SlidersHorizontal, X, PackageOpen } from 'lucide-react';
import { ProductCard } from '@/components/store/ProductCard';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';

function ShopContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [facets, setFacets] = useState({ sizes: [], colors: [] });
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const search = searchParams.get('search') || '';
  const category = searchParams.get('category') || '';
  const size = searchParams.get('size') || '';
  const color = searchParams.get('color') || '';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Number(searchParams.get('page') || 1);

  const [searchInput, setSearchInput] = useState(search);
  const [minInput, setMinInput] = useState(minPrice);
  const [maxInput, setMaxInput] = useState(maxPrice);

  useEffect(() => {
    setSearchInput(search);
    setMinInput(minPrice);
    setMaxInput(maxPrice);
  }, [search, minPrice, maxPrice]);

  const updateParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams.toString());
      Object.entries(patch).forEach(([k, v]) => {
        if (v === '' || v === null || v === undefined) next.delete(k);
        else next.set(k, String(v));
      });
      if (!('page' in patch)) next.delete('page');
      const qs = next.toString();
      router.push(qs ? `/shop?${qs}` : '/shop', { scroll: false });
    },
    [router, searchParams]
  );

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((d) => setCategories(d.categories || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (category) qs.set('category', category);
    if (size) qs.set('size', size);
    if (color) qs.set('color', color);
    if (minPrice) qs.set('minPrice', minPrice);
    if (maxPrice) qs.set('maxPrice', maxPrice);
    qs.set('sort', sort);
    qs.set('page', String(page));
    qs.set('limit', '12');
    qs.set('facets', 'true');

    fetch(`/api/products?${qs.toString()}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Failed to load catalog.');
        return d;
      })
      .then((d) => {
        if (!active) return;
        setProducts(d.products || []);
        setPagination(d.pagination || { page: 1, totalPages: 1, total: 0 });
        if (d.facets) setFacets(d.facets);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [search, category, size, color, minPrice, maxPrice, sort, page]);

  const hasFilters = Boolean(search || category || size || color || minPrice || maxPrice);

  function clearAll() {
    router.push('/shop');
    setMobileFiltersOpen(false);
  }

  function applySearch(e) {
    e.preventDefault();
    updateParams({ search: searchInput.trim() });
  }

  function applyPrice(e) {
    e.preventDefault();
    updateParams({ minPrice: minInput.trim(), maxPrice: maxInput.trim() });
  }

  const filterPanel = (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-obsidian">
          <Filter className="h-3.5 w-3.5" />
          Filters
        </h2>
        {hasFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="text-xs font-medium text-accent hover:underline"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Category */}
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Category
        </h3>
        <div className="mt-2.5 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => updateParams({ category: '' })}
            className={`rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${
              !category ? 'bg-obsidian font-medium text-bone' : 'text-obsidian hover:bg-sand'
            }`}
          >
            All Categories
          </button>
          {categories.map((c) => {
            const active = String(c.CategoryID) === String(category);
            return (
              <button
                key={c.CategoryID}
                type="button"
                onClick={() => {
                  updateParams({ category: c.CategoryID });
                  setMobileFiltersOpen(false);
                }}
                className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${
                  active ? 'bg-obsidian font-medium text-bone' : 'text-obsidian hover:bg-sand'
                }`}
              >
                <span>{c.CategoryName}</span>
                <span className={`text-xs ${active ? 'text-bone/70' : 'text-ink-muted'}`}>
                  {c.ProductCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Size */}
      {facets.sizes.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Size
          </h3>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {facets.sizes.map((s) => {
              const active = size === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => updateParams({ size: active ? '' : s })}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-obsidian bg-obsidian text-bone'
                      : 'border-linen bg-white text-obsidian hover:border-obsidian/40'
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Color */}
      {facets.colors.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Color
          </h3>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {facets.colors.map((c) => {
              const active = color === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateParams({ color: active ? '' : c })}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-accent bg-accent text-white'
                      : 'border-linen bg-white text-obsidian hover:border-obsidian/40'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Price */}
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Price Range (LKR)
        </h3>
        <form onSubmit={applyPrice} className="mt-2.5 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="0"
              placeholder="Min"
              value={minInput}
              onChange={(e) => setMinInput(e.target.value)}
              className="w-full rounded-lg border border-linen bg-white px-2.5 py-1.5 text-sm focus:border-obsidian focus:outline-none"
            />
            <input
              type="number"
              min="0"
              placeholder="Max"
              value={maxInput}
              onChange={(e) => setMaxInput(e.target.value)}
              className="w-full rounded-lg border border-linen bg-white px-2.5 py-1.5 text-sm focus:border-obsidian focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg border border-obsidian bg-white py-1.5 text-xs font-semibold text-obsidian hover:bg-obsidian hover:text-bone transition-colors"
          >
            Apply Price
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-linen pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
            ONE-K Catalog
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
            {category
              ? categories.find((c) => String(c.CategoryID) === String(category))?.CategoryName || 'Shop Collection'
              : 'Shop Collection'}
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            {loading ? 'Loading items…' : `${pagination.total} piece(s) available`}
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <form onSubmit={applySearch} className="flex gap-1.5">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search products or SKU…"
                className="w-full rounded-lg border border-linen bg-white py-2 pl-9 pr-3 text-sm focus:border-obsidian focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-obsidian px-3.5 py-2 text-xs font-semibold text-bone hover:bg-charcoal"
            >
              Go
            </button>
          </form>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-linen bg-white px-3 py-2 text-xs font-semibold text-obsidian lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters{hasFilters ? ' •' : ''}
            </button>

            <select
              aria-label="Sort products"
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value })}
              className="flex-1 rounded-lg border border-linen bg-white px-3 py-2 text-xs font-medium text-obsidian focus:border-obsidian focus:outline-none sm:flex-none"
            >
              <option value="newest">Newest Arrivals</option>
              <option value="popular">Best Sellers</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="name">Name: A to Z</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main layout */}
      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-28 rounded-xl border border-linen bg-white p-5">
            {filterPanel}
          </div>
        </aside>

        {/* Product Grid */}
        <div className="lg:col-span-9">
          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="space-y-2.5 rounded-xl border border-linen bg-white p-3">
                  <Skeleton className="aspect-[3/4] w-full" />
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ))}
            </div>
          ) : products.length === 0 ? (
            <EmptyState
              icon={PackageOpen}
              title="No matching items found"
              description="Try adjusting your search keywords, clearing filters, or browsing another category."
              action={
                hasFilters && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone"
                  >
                    Clear All Filters
                  </button>
                )
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3">
                {products.map((p) => (
                  <ProductCard key={p.ProductID} product={p} />
                ))}
              </div>

              {pagination.totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => updateParams({ page: page - 1 })}
                    className="rounded-lg border border-linen bg-white px-3.5 py-2 text-xs font-semibold text-obsidian hover:bg-sand disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="px-3 text-xs font-medium text-ink-muted tabular-nums">
                    Page {page} of {pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => updateParams({ page: page + 1 })}
                    className="rounded-lg border border-linen bg-white px-3.5 py-2 text-xs font-semibold text-obsidian hover:bg-sand disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile filter drawer */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <div className="relative ml-auto flex h-full w-full max-w-xs flex-col bg-bone shadow-2xl">
            <div className="flex items-center justify-between border-b border-linen px-5 py-4">
              <span className="font-semibold text-obsidian">Filter Collection</span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filters"
                className="rounded-md p-1 text-ink-muted hover:bg-sand"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">{filterPanel}</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ShopPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12">
          <Skeleton className="h-10 w-64" />
        </div>
      }
    >
      <ShopContent />
    </Suspense>
  );
}
