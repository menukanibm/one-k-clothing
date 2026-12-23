import Link from 'next/link';
import { ArrowRight, Plane, Sparkles, ShieldCheck, Store } from 'lucide-react';
import { getPool } from '@/lib/db';
import { getPublicSettings, getShopSettings } from '@/lib/settings';
import { ProductCard } from '@/components/store/ProductCard';

export const dynamic = 'force-dynamic';

const CATEGORY_FALLBACK_IMAGES = {
  'T-Shirts': 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=700&q=75',
  'Shirts': 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=700&q=75',
  'Skirts': 'https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?auto=format&fit=crop&w=700&q=75',
  'Trousers': 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=700&q=75',
  'Slippers': 'https://images.unsplash.com/photo-1603487742131-4160ec999306?auto=format&fit=crop&w=700&q=75',
  'Bags': 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=700&q=75',
  'Accessories & Makeup': 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=700&q=75',
};

async function loadHomeData() {
  const pool = await getPool();
  const res = await pool.request().query(`
    SELECT
      c.CategoryID,
      c.CategoryName,
      (SELECT COUNT(*) FROM dbo.Products p WHERE p.CategoryID = c.CategoryID AND p.IsActive = 1) AS ProductCount,
      (SELECT TOP 1 p2.ImageUrl FROM dbo.Products p2 WHERE p2.CategoryID = c.CategoryID AND p2.IsActive = 1 AND p2.ImageUrl IS NOT NULL ORDER BY p2.CreatedAt DESC) AS SampleImageUrl
    FROM dbo.Categories c
    ORDER BY c.CategoryID;

    SELECT TOP 8
      p.ProductID,
      p.ProductName,
      p.CategoryID,
      c.CategoryName,
      p.SellingPrice,
      p.ImageUrl,
      ISNULL(stk.TotalStock, 0) AS TotalStock
    FROM dbo.Products p
    INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
    LEFT JOIN (
      SELECT ProductID, SUM(StockQty) AS TotalStock
      FROM dbo.ProductVariants
      GROUP BY ProductID
    ) stk ON p.ProductID = stk.ProductID
    WHERE p.IsActive = 1
    ORDER BY p.CreatedAt DESC, p.ProductID DESC;

    SELECT TOP 4
      p.ProductID,
      p.ProductName,
      p.CategoryID,
      c.CategoryName,
      p.SellingPrice,
      p.ImageUrl,
      ISNULL(stk.TotalStock, 0) AS TotalStock,
      ISNULL(sales.UnitsSold, 0) AS UnitsSold
    FROM dbo.Products p
    INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
    LEFT JOIN (
      SELECT ProductID, SUM(StockQty) AS TotalStock
      FROM dbo.ProductVariants
      GROUP BY ProductID
    ) stk ON p.ProductID = stk.ProductID
    LEFT JOIN (
      SELECT pv.ProductID, SUM(oi.Quantity) AS UnitsSold
      FROM dbo.OrderItems oi
      INNER JOIN dbo.Orders o ON oi.OrderID = o.OrderID AND o.OrderStatus <> 'Cancelled'
      INNER JOIN dbo.ProductVariants pv ON oi.VariantID = pv.VariantID
      GROUP BY pv.ProductID
    ) sales ON p.ProductID = sales.ProductID
    WHERE p.IsActive = 1
    ORDER BY ISNULL(sales.UnitsSold, 0) DESC, p.ProductID ASC;
  `);

  return {
    categories: res.recordsets[0] || [],
    newArrivals: res.recordsets[1] || [],
    bestSellers: res.recordsets[2] || [],
  };
}

export default async function HomePage() {
  const settings = getPublicSettings(await getShopSettings());
  let data = { categories: [], newArrivals: [], bestSellers: [] };
  let dbError = null;

  try {
    data = await loadHomeData();
  } catch (err) {
    dbError = err.message;
  }

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-obsidian text-bone">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(180,83,9,0.28),transparent_55%)]" />
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-12">
          <div className="relative z-10 lg:col-span-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
              <Plane className="h-3.5 w-3.5" />
              Direct from Bangkok
            </p>
            <h1 className="mt-5 font-serif text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Effortless silhouettes, imported for everyday elegance.
            </h1>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-bone/75 sm:text-base">
              Discover curated Thai fashion, footwear, structured bags, and
              accessories—selected in Bangkok and brought exclusively to{' '}
              {settings.StoreName} in Kurunegala.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 rounded-full bg-amber-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-amber-700"
              >
                Shop Collection
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/shop?sort=newest"
                className="inline-flex items-center gap-2 rounded-full border border-white/25 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                New Arrivals
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-3 gap-4 border-t border-white/10 pt-6 text-xs text-bone/70">
              <div className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>Curated seasonal drops</span>
              </div>
              <div className="flex items-start gap-2">
                <Store className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>Kurunegala boutique & online</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>Easy 7-day exchanges</span>
              </div>
            </div>
          </div>

          <div className="relative lg:col-span-6">
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="aspect-[3/4] overflow-hidden rounded-2xl border border-white/10 bg-charcoal">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&q=80"
                  alt="Bangkok street style apparel at ONE-K"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="mt-6 aspect-[3/4] overflow-hidden rounded-2xl border border-white/10 bg-charcoal sm:mt-10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=800&q=80"
                  alt="Modern boutique fashion pieces curated for Kurunegala"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {dbError && (
        <div className="mx-auto mt-6 max-w-7xl px-4 sm:px-6">
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            Unable to load storefront catalog from the database: {dbError}
          </div>
        </div>
      )}

      {/* Seven Category Tiles */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
              Browse Departments
            </p>
            <h2 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
              Shop by Category
            </h2>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-1 text-sm font-semibold text-obsidian hover:text-accent"
          >
            View all
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {data.categories.map((cat, idx) => {
            const imgSrc =
              cat.SampleImageUrl ||
              CATEGORY_FALLBACK_IMAGES[cat.CategoryName] ||
              CATEGORY_FALLBACK_IMAGES['T-Shirts'];
            return (
              <Link
                key={cat.CategoryID}
                href={`/shop?category=${cat.CategoryID}`}
                className={`group relative overflow-hidden rounded-xl border border-linen bg-charcoal ${
                  idx === 0 ? 'col-span-2 aspect-[16/9] sm:col-span-1 sm:aspect-[4/5]' : 'aspect-[4/5]'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imgSrc}
                  alt={cat.CategoryName}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4">
                  <p className="font-serif text-xl font-semibold text-white">
                    {cat.CategoryName}
                  </p>
                  <p className="mt-0.5 text-xs text-white/75">
                    {cat.ProductCount}{' '}
                    {Number(cat.ProductCount) === 1 ? 'item' : 'items'}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* New Arrivals */}
      <section className="border-y border-linen bg-sand/55">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
                Just Landed
              </p>
              <h2 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
                New Arrivals
              </h2>
            </div>
            <Link
              href="/shop?sort=newest"
              className="inline-flex items-center gap-1 text-sm font-semibold text-obsidian hover:text-accent"
            >
              See more
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {data.newArrivals.length > 0 ? (
            <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
              {data.newArrivals.map((p) => (
                <ProductCard key={p.ProductID} product={p} />
              ))}
            </div>
          ) : (
            <div className="mt-7 rounded-xl border border-dashed border-linen bg-white p-10 text-center text-sm text-ink-muted">
              No active products yet. Seed the catalog or add products from the Staff Dashboard.
            </div>
          )}
        </div>
      </section>

      {/* Best Sellers */}
      {data.bestSellers.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
                Customer Favorites
              </p>
              <h2 className="mt-1 font-serif text-3xl font-semibold text-obsidian sm:text-4xl">
                Best Sellers
              </h2>
            </div>
            <Link
              href="/shop?sort=popular"
              className="inline-flex items-center gap-1 text-sm font-semibold text-obsidian hover:text-accent"
            >
              Browse all
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {data.bestSellers.map((p) => (
              <ProductCard key={p.ProductID} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Imported from Bangkok Story */}
      <section
        id="bangkok-story"
        className="border-t border-linen bg-obsidian text-bone"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1000&q=80"
              alt="Curated boutique racks at ONE-K"
              loading="lazy"
              className="aspect-[4/3] w-full object-cover"
            />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-400">
              Our Heritage
            </p>
            <h2 className="mt-2 font-serif text-3xl font-semibold text-white sm:text-4xl">
              Imported from Bangkok, tailored for Sri Lanka
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-bone/80 sm:text-base">
              {settings.BangkokStory}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-6 text-xs text-bone/70">
              <div>
                <p className="font-serif text-2xl font-bold text-white">7</p>
                <p>Curated Departments</p>
              </div>
              <div>
                <p className="font-serif text-2xl font-bold text-white">100%</p>
                <p>Bangkok Sourced</p>
              </div>
              <div>
                <p className="font-serif text-2xl font-bold text-white">LKR</p>
                <p>Honest Local Pricing</p>
              </div>
            </div>
            <div className="mt-8">
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 rounded-full bg-bone px-6 py-3 text-sm font-semibold text-obsidian hover:bg-white"
              >
                Explore the Edit
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
