'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import {
  getCloudinaryVideoPoster,
  transformCloudinaryImage,
  transformCloudinaryVideo,
} from '@/lib/cloudinary';

export function ProductGallery({ media = [], productName = 'Product', selectedColor = '' }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef(null);
  const touchStartY = useRef(null);
  const thumbRefs = useRef([]);

  const items = Array.isArray(media) ? media : [];
  const safeIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;
  const current = items[safeIndex] || null;

  // Jump to the first media item matching selectedColor (trim, ignore case).
  // If none matches, keep the current view. All thumbnails stay visible.
  useEffect(() => {
    if (!selectedColor || items.length === 0) return;
    const target = String(selectedColor).trim().toLowerCase();
    if (!target) return;
    const matchIdx = items.findIndex(
      (m) => String(m.ColorName || '').trim().toLowerCase() === target
    );
    if (matchIdx >= 0) {
      setActiveIndex(matchIdx);
    }
  }, [selectedColor, items]);

  // Keep active thumbnail visible inside the horizontal scroll strip
  useEffect(() => {
    const el = thumbRefs.current[safeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [safeIndex]);

  function goPrev() {
    if (items.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
  }

  function goNext() {
    if (items.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % items.length);
  }

  function handleKeyDown(e) {
    if (items.length <= 1) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    }
  }

  function handleTouchStart(e) {
    if (items.length <= 1) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
  }

  function handleTouchEnd(e) {
    if (items.length <= 1 || touchStartX.current === null) return;
    const touch = e.changedTouches?.[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartX.current;
    const dy = touch.clientY - (touchStartY.current ?? touch.clientY);
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) goNext();
      else goPrev();
    }
  }

  if (items.length === 0) {
    return (
      <div className="overflow-hidden rounded-2xl border border-linen bg-sand">
        <div className="flex aspect-[3/4] w-full items-center justify-center font-serif text-4xl tracking-[0.2em] text-ink-muted/40">
          ONE-K
        </div>
      </div>
    );
  }

  const currentIsVideo = current?.MediaType === 'video';
  const mainAlt = `${productName}${current?.ColorName ? ` — ${current.ColorName}` : ''} (${
    currentIsVideo ? 'Video' : 'Photo'
  } ${safeIndex + 1} of ${items.length})`;

  return (
    <div
      className="space-y-3 outline-none"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`${productName} media gallery`}
    >
      {/* Main Media Frame — fixed aspect-[3/4] to prevent layout jumps */}
      <div
        className="group relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-linen bg-sand select-none"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {currentIsVideo ? (
          <video
            key={current.MediaUrl}
            src={transformCloudinaryVideo(current.MediaUrl)}
            poster={getCloudinaryVideoPoster(current.MediaUrl, 900) || undefined}
            controls
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={mainAlt}
            className="h-full w-full bg-black object-cover"
          />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={transformCloudinaryImage(current.MediaUrl, 1200)}
            srcSet={
              current.MediaUrl.includes('res.cloudinary.com/')
                ? `${transformCloudinaryImage(current.MediaUrl, 600)} 600w, ${transformCloudinaryImage(
                    current.MediaUrl,
                    1000
                  )} 1000w, ${transformCloudinaryImage(current.MediaUrl, 1400)} 1400w`
                : undefined
            }
            sizes="(max-width: 768px) 100vw, 50vw"
            alt={mainAlt}
            className="h-full w-full object-cover"
          />
        )}

        {/* Slide navigation arrows */}
        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous media"
              className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-obsidian shadow-sm backdrop-blur-sm transition hover:bg-white focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next media"
              className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-obsidian shadow-sm backdrop-blur-sm transition hover:bg-white focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            >
              <ChevronRight className="h-5 w-5" />
            </button>

            <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
              {safeIndex + 1} / {items.length}
            </span>
          </>
        )}
      </div>

      {/* Horizontal Scrollable Thumbnail Strip */}
      {items.length > 1 && (
        <div
          className="no-scrollbar flex max-w-full gap-2 overflow-x-auto pb-1"
          role="listbox"
          aria-label="Product media thumbnails"
        >
          {items.map((item, idx) => {
            const isActive = idx === safeIndex;
            const isVideo = item.MediaType === 'video';
            const thumbSrc = isVideo
              ? getCloudinaryVideoPoster(item.MediaUrl, 240)
              : transformCloudinaryImage(item.MediaUrl, 240);

            return (
              <button
                key={`${item.MediaId ?? 'legacy'}-${item.MediaUrl}-${idx}`}
                ref={(el) => {
                  thumbRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={isActive}
                aria-label={`View ${isVideo ? 'video' : 'image'} ${idx + 1}${
                  item.ColorName ? ` (${item.ColorName})` : ''
                }`}
                onClick={() => setActiveIndex(idx)}
                className={`relative h-20 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-sand transition-all ${
                  isActive
                    ? 'border-obsidian ring-2 ring-accent/35'
                    : 'border-linen opacity-75 hover:opacity-100'
                }`}
              >
                {thumbSrc ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={thumbSrc}
                    alt={`${productName} thumbnail ${idx + 1}`}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-charcoal text-white">
                    <Play className="h-5 w-5" />
                  </div>
                )}

                {isVideo && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-obsidian shadow">
                      <Play className="h-3.5 w-3.5 fill-current pl-0.5" />
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
