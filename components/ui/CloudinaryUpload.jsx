'use client';

import { useRef, useState } from 'react';
import { UploadCloud, X, Image as ImageIcon, Loader2 } from 'lucide-react';
import { uploadImageToCloudinary, validateImageFile } from '@/lib/cloudinary';

export function CloudinaryUpload({ value, onChange, disabled = false }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  async function handleFile(file) {
    setError('');
    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setUploading(true);
    setProgress(0);
    try {
      const result = await uploadImageToCloudinary(file, (pct) => setProgress(pct));
      onChange?.(result.url);
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (disabled || uploading) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  }

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !uploading) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`relative rounded-xl border-2 border-dashed transition-colors ${
          dragging
            ? 'border-accent bg-amber-50/60'
            : 'border-linen bg-white hover:border-obsidian/40'
        } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = '';
          }}
        />

        {value ? (
          <div className="flex items-center gap-4 p-3">
            <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-linen bg-sand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={value}
                alt="Uploaded product preview"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="truncate text-xs font-medium text-obsidian">{value}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={uploading}
                  className="rounded-md border border-linen bg-sand px-2.5 py-1 text-xs font-medium text-obsidian hover:bg-linen"
                >
                  Replace image
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChange?.('');
                    setError('');
                  }}
                  disabled={uploading}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="flex w-full flex-col items-center justify-center px-4 py-7 text-center"
          >
            {uploading ? (
              <Loader2 className="h-7 w-7 animate-spin text-accent" />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sand text-obsidian">
                <UploadCloud className="h-5 w-5" />
              </div>
            )}
            <p className="mt-2.5 text-sm font-medium text-obsidian">
              {uploading ? `Uploading image… ${progress}%` : 'Click or drag product image here'}
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
              <ImageIcon className="h-3 w-3" />
              JPG, PNG, WebP, GIF, AVIF · Max 5 MB
            </p>
          </button>
        )}

        {uploading && (
          <div className="px-3 pb-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-sand">
              <div
                className="h-full rounded-full bg-accent transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
