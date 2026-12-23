import {
  isValidProductMediaUrl,
  MAX_PRODUCT_MEDIA_ITEMS,
  MAX_PRODUCT_VIDEO_ITEMS,
} from './cloudinary.js';
import { createHttpError } from './http.js';

/**
 * Validates and normalizes an incoming product `media` array for POST/PUT.
 * Enforces:
 *  - max 12 items total
 *  - max 2 videos
 *  - only https://res.cloudinary.com/ou0npwh8/ URLs (or preserves an existing legacy ImageUrl on first edit if unchanged)
 *  - valid mediaType ('image' | 'video')
 */
export function validateAndNormalizeMedia(rawMedia, { existingImageUrl = null } = {}) {
  if (!Array.isArray(rawMedia)) {
    throw createHttpError('media must be an array.', 400);
  }
  if (rawMedia.length > MAX_PRODUCT_MEDIA_ITEMS) {
    throw createHttpError(
      `A product can have at most ${MAX_PRODUCT_MEDIA_ITEMS} media items.`,
      400
    );
  }

  let videoCount = 0;
  const cleaned = [];

  for (let i = 0; i < rawMedia.length; i += 1) {
    const item = rawMedia[i] || {};
    const mediaType = String(item.mediaType || item.MediaType || '').trim().toLowerCase();
    const mediaUrl = String(item.mediaUrl || item.MediaUrl || '').trim();
    const rawColor = item.colorName ?? item.ColorName ?? '';
    const colorName = String(rawColor || '').trim().slice(0, 100) || null;

    if (mediaType !== 'image' && mediaType !== 'video') {
      throw createHttpError(`Invalid mediaType "${mediaType}". Must be "image" or "video".`, 400);
    }
    if (!mediaUrl) {
      throw createHttpError('Each media item must include a mediaUrl.', 400);
    }

    const isPreservedLegacyImage =
      mediaType === 'image' &&
      existingImageUrl &&
      mediaUrl === String(existingImageUrl).trim();

    if (!isPreservedLegacyImage && !isValidProductMediaUrl(mediaUrl)) {
      throw createHttpError(
        'Media URL must start with https://res.cloudinary.com/ou0npwh8/.',
        400
      );
    }

    if (mediaType === 'video') {
      videoCount += 1;
      if (videoCount > MAX_PRODUCT_VIDEO_ITEMS) {
        throw createHttpError(
          `A product can have at most ${MAX_PRODUCT_VIDEO_ITEMS} videos.`,
          400
        );
      }
    }

    cleaned.push({
      mediaType,
      mediaUrl,
      colorName,
      sortOrder: i,
    });
  }

  // Products.ImageUrl is NVARCHAR(255) — always first image in order, never a video
  const firstImage = cleaned.find((m) => m.mediaType === 'image');
  let coverImageUrl = firstImage ? firstImage.mediaUrl : null;
  if (coverImageUrl && coverImageUrl.length > 255) {
    throw createHttpError(
      'Cover image URL exceeds the 255-character limit of Products.ImageUrl.',
      400
    );
  }

  return { items: cleaned, coverImageUrl };
}

/**
 * Formats DB ProductMedia rows, or falls back to Products.ImageUrl as a single image item.
 */
export function buildProductMediaResponse(mediaRows, fallbackImageUrl) {
  if (Array.isArray(mediaRows) && mediaRows.length > 0) {
    return mediaRows.map((m) => ({
      MediaId: m.MediaId,
      ProductId: m.ProductId,
      MediaType: m.MediaType,
      MediaUrl: m.MediaUrl,
      ColorName: m.ColorName || null,
      SortOrder: Number(m.SortOrder ?? 0),
    }));
  }

  if (fallbackImageUrl && String(fallbackImageUrl).trim()) {
    return [
      {
        MediaId: null,
        ProductId: null,
        MediaType: 'image',
        MediaUrl: String(fallbackImageUrl).trim(),
        ColorName: null,
        SortOrder: 0,
        isLegacyFallback: true,
      },
    ];
  }

  return [];
}
