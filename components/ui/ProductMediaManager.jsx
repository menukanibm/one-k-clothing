'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Film,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  Play,
  RotateCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  getCloudinaryVideoPoster,
  MAX_PRODUCT_MEDIA_ITEMS,
  MAX_PRODUCT_VIDEO_ITEMS,
  transformCloudinaryImage,
  uploadMediaToCloudinary,
  validateProductMediaFile,
} from '@/lib/cloudinary';

let localIdSeq = 0;

/**
 * Multi-media uploader & reorderer for admin product form.
 * Supports images (<=5 MB) and videos (<=50 MB), max 12 items, max 2 videos.
 * Removing an item removes it from the product list only (not from Cloudinary).
 */
export function ProductMediaManager({
  items = [],
  onChange,
  variantColors = [],
  onUploadingChange,
  disabled = false,
}) {
  const inputRef = useRef(null);
  const dragIndexRef = useRef(null);

  const [draggingFiles, setDraggingFiles] = useState(false);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const [queue, setQueue] = useState([]); // { id, file, mediaType, previewUrl, progress, status, error }
  const [errors, setErrors] = useState([]);

  const uploadingCount = queue.filter((q) => q.status === 'uploading').length;

  useEffect(() => {
    onUploadingChange?.(uploadingCount > 0);
  }, [uploadingCount, onUploadingChange]);

  // Clean up object URLs on unmount
  const queueRef = useRef(queue);
  queueRef.current = queue;
  useEffect(() => {
    return () => {
      for (const q of queueRef.current) {
        if (q.previewUrl) URL.revokeObjectURL(q.previewUrl);
      }
    };
  }, []);

  const coverIndex = items.findIndex((m) => m.MediaType === 'image');

  function startUpload(entry) {
    setQueue((prev) =>
      prev.map((q) =>
        q.id === entry.id ? { ...q, status: 'uploading', progress: 0, error: '' } : q
      )
    );

    uploadMediaToCloudinary(entry.file, {
      mediaType: entry.mediaType,
      onProgress: (pct) => {
        setQueue((prev) =>
          prev.map((q) => (q.id === entry.id ? { ...q, progress: pct } : q))
        );
      },
    })
      .then((result) => {
        onChange?.((prevItems) => [
          ...prevItems,
          {
            tempId: `new-${entry.id}`,
            MediaId: null,
            MediaType: result.mediaType,
            MediaUrl: result.url,
            ColorName: '',
          },
        ]);
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
        setQueue((prev) => prev.filter((q) => q.id !== entry.id));
      })
      .catch((err) => {
        const msg = err?.message || 'Upload failed.';
        setQueue((prev) =>
          prev.map((q) =>
            q.id === entry.id ? { ...q, status: 'error', error: msg } : q
          )
        );
      });
  }

  function handleIncomingFiles(fileList) {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const rejections = [];
    const activePending = queue.filter((q) => q.status !== 'error');
    let currentTotal = items.length + activePending.length;
    let currentVideos =
      items.filter((m) => m.MediaType === 'video').length +
      activePending.filter((q) => q.mediaType === 'video').length;

    const toQueue = [];

    for (const file of incoming) {
      const check = validateProductMediaFile(file);
      if (!check.valid) {
        rejections.push(check.error);
        continue;
      }
      if (currentTotal >= MAX_PRODUCT_MEDIA_ITEMS) {
        rejections.push(
          `"${file.name}" rejected: maximum ${MAX_PRODUCT_MEDIA_ITEMS} media items per product.`
        );
        continue;
      }
      if (check.mediaType === 'video' && currentVideos >= MAX_PRODUCT_VIDEO_ITEMS) {
        rejections.push(
          `"${file.name}" rejected: maximum ${MAX_PRODUCT_VIDEO_ITEMS} videos per product.`
        );
        continue;
      }

      currentTotal += 1;
      if (check.mediaType === 'video') currentVideos += 1;

      const id = ++localIdSeq;
      const previewUrl = URL.createObjectURL(file);
      toQueue.push({
        id,
        file,
        mediaType: check.mediaType,
        previewUrl,
        progress: 0,
        status: 'uploading',
        error: '',
      });
    }

    setErrors(rejections);
    if (toQueue.length > 0) {
      setQueue((prev) => [...prev, ...toQueue]);
      toQueue.forEach((entry) => startUpload(entry));
    }
  }

  function removeSavedItem(idx) {
    onChange?.((prev) => prev.filter((_, i) => i !== idx));
  }

  function moveItem(fromIdx, toIdx) {
    if (toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
    onChange?.((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }

  function updateItemColor(idx, colorName) {
    onChange?.((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, ColorName: colorName } : m))
    );
  }

  function removeQueueItem(id) {
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  }

  const totalVideos = items.filter((m) => m.MediaType === 'video').length;

  return (
    <div className="space-y-3">
      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && dragIndexRef.current === null) setDraggingFiles(true);
        }}
        onDragLeave={() => setDraggingFiles(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDraggingFiles(false);
          if (disabled || dragIndexRef.current !== null) return;
          if (e.dataTransfer?.files?.length) {
            handleIncomingFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
          draggingFiles
            ? 'border-accent bg-amber-50/70'
            : 'border-linen bg-white hover:border-obsidian/40'
        } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,video/*"
          className="sr-only"
          onChange={(e) => {
            handleIncomingFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
          className="flex w-full flex-col items-center justify-center py-2"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sand text-obsidian">
            <UploadCloud className="h-5 w-5" />
          </div>
          <p className="mt-2 text-xs font-semibold text-obsidian">
            Click or drag images &amp; videos here
          </p>
          <p className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <ImageIcon className="h-3 w-3" /> Images ≤ 5 MB
            </span>
            <span className="inline-flex items-center gap-1">
              <Film className="h-3 w-3" /> Videos ≤ 50 MB (max {MAX_PRODUCT_VIDEO_ITEMS})
            </span>
            <span>
              {items.length}/{MAX_PRODUCT_MEDIA_ITEMS} used · {totalVideos}/{MAX_PRODUCT_VIDEO_ITEMS} videos
            </span>
          </p>
        </button>
      </div>

      {/* Validation rejections */}
      {errors.length > 0 && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {errors.map((err, i) => (
            <p key={i}>{err}</p>
          ))}
        </div>
      )}

      {/* Upload Queue */}
      {queue.length > 0 && (
        <div className="space-y-2">
          {queue.map((entry) => (
            <div
              key={entry.id}
              className="flex items-center gap-3 rounded-lg border border-linen bg-white p-2.5"
            >
              <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded bg-sand">
                {entry.mediaType === 'video' ? (
                  <video
                    src={entry.previewUrl}
                    muted
                    className="h-full w-full object-cover"
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={entry.previewUrl}
                    alt={entry.file.name}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-obsidian">{entry.file.name}</span>
                  <span className="shrink-0 text-[11px] font-semibold text-ink-muted tabular-nums">
                    {entry.status === 'uploading' ? `${entry.progress}%` : 'Failed'}
                  </span>
                </div>
                {entry.status === 'uploading' ? (
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sand">
                      <div
                        className="h-full rounded-full bg-accent transition-all duration-150"
                        style={{ width: `${entry.progress}%` }}
                      />
                    </div>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  </div>
                ) : (
                  <p className="text-[11px] text-red-700">{entry.error}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {entry.status === 'error' && (
                  <button
                    type="button"
                    onClick={() => startUpload(entry)}
                    aria-label={`Retry uploading ${entry.file.name}`}
                    className="rounded-md border border-linen bg-sand px-2 py-1 text-[11px] font-semibold text-obsidian hover:bg-linen"
                  >
                    <RotateCw className="inline h-3 w-3 mr-1" />
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeQueueItem(entry.id)}
                  aria-label={`Remove ${entry.file.name}`}
                  className="rounded-md p-1 text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Saved / Reorderable Media Grid */}
      {items.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {items.map((item, idx) => {
            const isVideo = item.MediaType === 'video';
            const isCover = idx === coverIndex;
            const thumbUrl = isVideo
              ? getCloudinaryVideoPoster(item.MediaUrl, 240)
              : transformCloudinaryImage(item.MediaUrl, 240);

            return (
              <div
                key={item.MediaId ?? item.tempId ?? `${item.MediaUrl}-${idx}`}
                draggable={!disabled}
                onDragStart={() => {
                  dragIndexRef.current = idx;
                }}
                onDragOver={(e) => {
                  if (dragIndexRef.current === null) return;
                  e.preventDefault();
                  setDragOverIdx(idx);
                }}
                onDragLeave={() => setDragOverIdx(null)}
                onDrop={(e) => {
                  if (dragIndexRef.current === null) return;
                  e.preventDefault();
                  moveItem(dragIndexRef.current, idx);
                  dragIndexRef.current = null;
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  dragIndexRef.current = null;
                  setDragOverIdx(null);
                }}
                className={`flex gap-2.5 rounded-xl border bg-white p-2.5 transition ${
                  dragOverIdx === idx
                    ? 'border-accent ring-2 ring-accent/25'
                    : isCover
                    ? 'border-obsidian/40'
                    : 'border-linen'
                }`}
              >
                <div className="relative h-24 w-18 shrink-0 overflow-hidden rounded-lg border border-linen bg-sand">
                  {thumbUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={thumbUrl}
                      alt={`Product media ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-charcoal text-white">
                      <Play className="h-5 w-5" />
                    </div>
                  )}
                  {isVideo && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <Play className="h-5 w-5 fill-white text-white" />
                    </span>
                  )}
                  {isCover && (
                    <span className="absolute left-1 top-1 rounded bg-obsidian/90 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                      Cover
                    </span>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
                  <div className="flex items-start justify-between gap-1">
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-obsidian">
                      <GripVertical className="h-3.5 w-3.5 cursor-grab text-ink-muted" />
                      <span>
                        #{idx + 1} · {isVideo ? 'Video' : 'Image'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSavedItem(idx)}
                      aria-label={`Remove media item ${idx + 1}`}
                      className="rounded p-1 text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Optional color link */}
                  <select
                    aria-label={`Color link for media item ${idx + 1}`}
                    value={item.ColorName || ''}
                    onChange={(e) => updateItemColor(idx, e.target.value)}
                    className="w-full rounded-md border border-linen bg-bone px-2 py-1 text-[11px] text-obsidian"
                  >
                    <option value="">All colors (general)</option>
                    {variantColors.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </select>

                  {/* Move buttons for touch screens */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, idx - 1)}
                      aria-label={`Move media item ${idx + 1} earlier`}
                      className="inline-flex flex-1 items-center justify-center gap-0.5 rounded border border-linen bg-bone py-1 text-[10px] font-semibold text-obsidian hover:bg-sand disabled:opacity-40"
                    >
                      <ArrowLeft className="h-3 w-3" /> Move
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, idx + 1)}
                      aria-label={`Move media item ${idx + 1} later`}
                      className="inline-flex flex-1 items-center justify-center gap-0.5 rounded border border-linen bg-bone py-1 text-[10px] font-semibold text-obsidian hover:bg-sand disabled:opacity-40"
                    >
                      Move <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-ink-muted">
        The first <strong>image</strong> in order becomes the cover image for cards, cart, POS, and receipts. Removing an item removes it from the product only (not from Cloudinary).
      </p>
    </div>
  );
}
