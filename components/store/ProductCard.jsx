import Link from 'next/link';
import { formatLKR } from '@/lib/format';

export function ProductCard({ product }) {
  const totalStock = Number(product.TotalStock ?? 0);
  const isOut = totalStock <= 0;

  return (
    <Link
      href={`/products/${product.ProductID}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-linen/80 bg-white transition-all hover:border-obsidian/30 hover:shadow-md"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-sand">
        {product.ImageUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={product.ImageUrl}
            alt={product.ProductName}
            loading="lazy"
            className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 ${
              isOut ? 'opacity-60 grayscale' : ''
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-sand font-serif text-3xl tracking-[0.2em] text-ink-muted/40">
            ONE-K
          </div>
        )}

        <div className="absolute left-3 top-3 flex flex-col gap-1.5">
          {isOut ? (
            <span className="rounded-full bg-obsidian/90 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white">
              Sold Out
            </span>
          ) : totalStock <= 5 ? (
            <span className="rounded-full bg-accent px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white">
              Only {totalStock} left
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          {product.CategoryName}
        </p>
        <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-obsidian group-hover:text-accent transition-colors">
          {product.ProductName}
        </h3>
        <div className="mt-auto flex items-center justify-between pt-3">
          <span className="text-sm font-bold text-obsidian tabular-nums">
            {formatLKR(product.SellingPrice)}
          </span>
          {Array.isArray(product.variants) && product.variants.length > 0 && (
            <span className="text-[11px] text-ink-muted">
              {product.variants.length}{' '}
              {product.variants.length === 1 ? 'option' : 'options'}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
