'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Minus,
  Plus,
  ShoppingBag,
  ShieldCheck,
  Plane,
  AlertTriangle,
} from 'lucide-react';
import { useCart } from '@/components/providers/CartProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { Badge, Skeleton } from '@/components/ui/Feedback';
import { formatLKR } from '@/lib/format';

export default function ProductDetailPage() {
  const { id } = useParams();
  const { addItem } = useCart();
  const toast = useToast();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [qty, setQty] = useState(1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/products/${id}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Product not found.');
        return d.product;
      })
      .then((prod) => {
        if (!active) return;
        setProduct(prod);
        const firstAvailable =
          (prod.variants || []).find((v) => v.StockQty > 0) || prod.variants?.[0];
        if (firstAvailable) {
          setSelectedColor(firstAvailable.Color || '');
          setSelectedSize(firstAvailable.Size || '');
        }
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
  }, [id]);

  const variants = useMemo(() => product?.variants || [], [product]);

  const uniqueColors = useMemo(
    () => Array.from(new Set(variants.map((v) => v.Color || 'Standard'))),
    [variants]
  );

  const uniqueSizes = useMemo(
    () => Array.from(new Set(variants.map((v) => v.Size || 'One Size'))),
    [variants]
  );

  const selectedVariant = useMemo(() => {
    return variants.find(
      (v) =>
        (v.Color || 'Standard') === (selectedColor || 'Standard') &&
        (v.Size || 'One Size') === (selectedSize || 'One Size')
    );
  }, [variants, selectedColor, selectedSize]);

  function isComboAvailable(colorVal, sizeVal) {
    const match = variants.find(
      (v) =>
        (v.Color || 'Standard') === colorVal &&
        (v.Size || 'One Size') === sizeVal
    );
    return Boolean(match && match.StockQty > 0);
  }

  function hasAnyStockForColor(colorVal) {
    return variants.some(
      (v) => (v.Color || 'Standard') === colorVal && v.StockQty > 0
    );
  }

  function hasAnyStockForSize(sizeVal) {
    return variants.some(
      (v) => (v.Size || 'One Size') === sizeVal && v.StockQty > 0
    );
  }

  function handleSelectColor(colorVal) {
    setSelectedColor(colorVal);
    setQty(1);
    // Keep current size if valid & in stock, else auto-pick first in-stock size for this color
    if (!isComboAvailable(colorVal, selectedSize || 'One Size')) {
      const next =
        variants.find((v) => (v.Color || 'Standard') === colorVal && v.StockQty > 0) ||
        variants.find((v) => (v.Color || 'Standard') === colorVal);
      if (next) setSelectedSize(next.Size || 'One Size');
    }
  }

  function handleSelectSize(sizeVal) {
    setSelectedSize(sizeVal);
    setQty(1);
    if (!isComboAvailable(selectedColor || 'Standard', sizeVal)) {
      const next =
        variants.find((v) => (v.Size || 'One Size') === sizeVal && v.StockQty > 0) ||
        variants.find((v) => (v.Size || 'One Size') === sizeVal);
      if (next) setSelectedColor(next.Color || 'Standard');
    }
  }

  function handleAddToCart() {
    if (!product || !selectedVariant || selectedVariant.StockQty <= 0) return;
    const clampedQty = Math.min(qty, selectedVariant.StockQty);
    addItem({
      productId: product.ProductID,
      variantId: selectedVariant.VariantID,
      productName: product.ProductName,
      categoryName: product.CategoryName,
      imageUrl: product.ImageUrl,
      size: selectedVariant.Size,
      color: selectedVariant.Color,
      sku: selectedVariant.SKU,
      unitPrice: Number(product.SellingPrice),
      stockQty: Number(selectedVariant.StockQty),
      quantity: clampedQty,
    });
    toast.success(
      'Added to bag',
      `${product.ProductName} (${[selectedVariant.Size, selectedVariant.Color].filter(Boolean).join(' / ')}) × ${clampedQty}`
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <Skeleton className="aspect-[3/4] w-full rounded-2xl" />
          <div className="space-y-4">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-accent" />
        <h1 className="mt-3 font-serif text-3xl font-semibold text-obsidian">
          Product Unavailable
        </h1>
        <p className="mt-2 text-sm text-ink-muted">{error || 'We could not find this item.'}</p>
        <Link
          href="/shop"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-obsidian px-5 py-2.5 text-sm font-semibold text-bone"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Shop
        </Link>
      </div>
    );
  }

  const maxStock = Number(selectedVariant?.StockQty || 0);
  const canBuy = Boolean(selectedVariant && maxStock > 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/shop"
        className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted hover:text-obsidian"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Shop
      </Link>

      <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2 lg:gap-12">
        {/* Image */}
        <div className="overflow-hidden rounded-2xl border border-linen bg-sand">
          {product.ImageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={product.ImageUrl}
              alt={product.ProductName}
              className="aspect-[3/4] w-full object-cover"
            />
          ) : (
            <div className="flex aspect-[3/4] w-full items-center justify-center font-serif text-4xl tracking-[0.2em] text-ink-muted/40">
              ONE-K
            </div>
          )}
        </div>

        {/* Details */}
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{product.CategoryName}</Badge>
            <Badge tone="accent">Imported from Bangkok</Badge>
          </div>

          <h1 className="mt-3 font-serif text-3xl font-semibold leading-tight text-obsidian sm:text-4xl">
            {product.ProductName}
          </h1>

          <p className="mt-3 text-2xl font-bold text-obsidian tabular-nums">
            {formatLKR(product.SellingPrice)}
          </p>

          {product.Description && (
            <p className="mt-4 text-sm leading-relaxed text-ink-muted">
              {product.Description}
            </p>
          )}

          {/* Color selector */}
          <div className="mt-6">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-obsidian">
                Color
              </span>
              <span className="text-ink-muted">{selectedColor || 'Standard'}</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {uniqueColors.map((col) => {
                const active = (selectedColor || 'Standard') === col;
                const anyStock = hasAnyStockForColor(col);
                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() => handleSelectColor(col)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition-all ${
                      active
                        ? 'border-obsidian bg-obsidian text-bone'
                        : anyStock
                        ? 'border-linen bg-white text-obsidian hover:border-obsidian'
                        : 'border-dashed border-linen bg-sand/60 text-ink-muted line-through'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {col}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Size selector */}
          <div className="mt-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-obsidian">
                Size
              </span>
              <span className="text-ink-muted">{selectedSize || 'One Size'}</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {uniqueSizes.map((sz) => {
                const active = (selectedSize || 'One Size') === sz;
                const comboExists = variants.some(
                  (v) =>
                    (v.Color || 'Standard') === (selectedColor || 'Standard') &&
                    (v.Size || 'One Size') === sz
                );
                const comboInStock = isComboAvailable(selectedColor || 'Standard', sz);
                const anyStock = hasAnyStockForSize(sz);
                const disabled = !comboExists;

                return (
                  <button
                    key={sz}
                    type="button"
                    disabled={disabled && !anyStock}
                    onClick={() => handleSelectSize(sz)}
                    className={`min-w-[52px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'border-obsidian bg-obsidian text-bone'
                        : comboInStock
                        ? 'border-linen bg-white text-obsidian hover:border-obsidian'
                        : 'border-dashed border-linen bg-sand/60 text-ink-muted line-through'
                    } disabled:cursor-not-allowed disabled:opacity-45`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live stock & SKU */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-linen bg-white px-4 py-3 text-xs">
            <div>
              <span className="text-ink-muted">SKU: </span>
              <span className="font-mono font-semibold text-obsidian">
                {selectedVariant?.SKU || 'Select option'}
              </span>
            </div>
            <div>
              {selectedVariant ? (
                maxStock === 0 ? (
                  <Badge tone="danger">Out of stock</Badge>
                ) : maxStock <= (selectedVariant.LowStockThreshold || 5) ? (
                  <Badge tone="warning">Only {maxStock} left in stock</Badge>
                ) : (
                  <Badge tone="success">{maxStock} in stock</Badge>
                )
              ) : (
                <Badge tone="neutral">Unavailable combination</Badge>
              )}
            </div>
          </div>

          {/* Quantity & Add to Cart */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <div className="inline-flex h-12 items-center justify-between rounded-xl border border-linen bg-white px-2 sm:w-36">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={!canBuy || qty <= 1}
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-obsidian hover:bg-sand disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center text-sm font-semibold tabular-nums">
                {canBuy ? qty : 0}
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={!canBuy || qty >= maxStock}
                onClick={() => setQty((q) => Math.min(maxStock, q + 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-obsidian hover:bg-sand disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={!canBuy}
              onClick={handleAddToCart}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-obsidian px-6 text-sm font-semibold text-bone transition-colors hover:bg-charcoal disabled:cursor-not-allowed disabled:bg-ink-muted/50"
            >
              <ShoppingBag className="h-4 w-4" />
              {canBuy ? 'Add to Bag' : 'Out of Stock'}
            </button>
          </div>

          {/* Assurances */}
          <div className="mt-8 grid grid-cols-1 gap-3 border-t border-linen pt-6 text-xs text-ink-muted sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <Plane className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <div>
                <p className="font-semibold text-obsidian">Authentic Bangkok Import</p>
                <p className="mt-0.5">Hand-selected directly for our Kurunegala boutique.</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <div>
                <p className="font-semibold text-obsidian">Easy 7-Day Exchanges</p>
                <p className="mt-0.5">Unworn items with original tags may be exchanged online or in-store.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
