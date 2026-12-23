export const CLOUDINARY_CLOUD_NAME =
  process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'ou0npwh8';
export const CLOUDINARY_ALLOWED_PREFIX = `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/`;

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_PRODUCT_MEDIA_ITEMS = 12;
export const MAX_PRODUCT_VIDEO_ITEMS = 2;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime', // .mov from iPhone
  'video/x-m4v',
];

export const ALLOWED_AVATAR_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

export function detectMediaType(file) {
  if (!file) return null;
  if (ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) return 'image';
  if (ALLOWED_VIDEO_MIME_TYPES.includes(file.type)) return 'video';
  // Fallback check by extension for browsers that leave MIME blank (e.g. some .mov files)
  const name = String(file.name || '').toLowerCase();
  if (/\.(jpe?g|png|webp|gif|avif)$/.test(name)) return 'image';
  if (/\.(mp4|webm|mov|m4v)$/.test(name)) return 'video';
  return null;
}

export function validateImageFile(file) {
  if (!file) return 'Please select an image file.';
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
    return 'Only image files (JPG, PNG, WebP, GIF, AVIF) are allowed.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Image size must be 5 MB or smaller.';
  }
  return null;
}

export function validateAvatarFile(file) {
  if (!file) return 'Please select an image file.';
  if (!ALLOWED_AVATAR_MIME_TYPES.includes(file.type)) {
    return 'Only JPG, PNG, or WebP images are allowed for profile photos.';
  }
  if (file.size > MAX_AVATAR_SIZE_BYTES) {
    return 'Profile photo must be 2 MB or smaller.';
  }
  return null;
}

export function validateProductMediaFile(file) {
  if (!file) return { valid: false, mediaType: null, error: 'No file selected.' };
  const mediaType = detectMediaType(file);
  if (!mediaType) {
    return {
      valid: false,
      mediaType: null,
      error: `Unsupported file type ("${file.name}"). Allowed: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV.`,
    };
  }
  if (mediaType === 'image' && file.size > MAX_IMAGE_SIZE_BYTES) {
    return {
      valid: false,
      mediaType: 'image',
      error: `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB. Images must be 5 MB or smaller.`,
    };
  }
  if (mediaType === 'video' && file.size > MAX_VIDEO_SIZE_BYTES) {
    return {
      valid: false,
      mediaType: 'video',
      error: `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB. Videos must be 50 MB or smaller.`,
    };
  }
  return { valid: true, mediaType, error: null };
}

export function isValidProductMediaUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return trimmed.startsWith('https://res.cloudinary.com/ou0npwh8/') && trimmed.length <= 500;
}

/**
 * Inject Cloudinary transformation segment into a Cloudinary delivery URL.
 * Non-Cloudinary URLs (e.g. legacy Unsplash seed images) are returned untouched.
 */
function insertCloudinaryTransform(url, transform) {
  if (!url || typeof url !== 'string') return url || '';
  if (!url.includes('res.cloudinary.com/')) return url;
  const marker = '/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return url;
  const before = url.slice(0, idx + marker.length);
  const after = url.slice(idx + marker.length);
  // Avoid duplicating if the exact transform prefix is already present
  if (after.startsWith(`${transform}/`)) return url;
  return `${before}${transform}/${after}`;
}

export function transformCloudinaryImage(url, width = null) {
  if (!url) return '';
  const parts = ['f_auto', 'q_auto'];
  if (width && Number.isInteger(width) && width > 0) {
    parts.push(`w_${width}`, 'c_limit');
  }
  return insertCloudinaryTransform(url, parts.join(','));
}

export function transformCloudinaryVideo(url) {
  if (!url) return '';
  return insertCloudinaryTransform(url, 'f_mp4,q_auto');
}

export function getCloudinaryVideoPoster(url, width = 600) {
  if (!url || !url.includes('res.cloudinary.com/')) return '';
  const transformed = insertCloudinaryTransform(url, `so_0,f_jpg,q_auto,w_${width},c_limit`);
  // Swap video extension to .jpg so browsers/CDNs treat it cleanly as a poster image
  return transformed.replace(/\.(mp4|mov|webm|m4v|ogv)(\?.*)?$/i, '.jpg$2');
}

export function getCloudinaryAvatarUrl(url, size = 192) {
  if (!url) return '';
  return insertCloudinaryTransform(url, `c_fill,g_face,w_${size},h_${size},f_auto,q_auto`);
}

export function uploadMediaToCloudinary(file, { mediaType, onProgress, folder = 'onek-clothing' } = {}) {
  return new Promise((resolve, reject) => {
    const check = validateProductMediaFile(file);
    if (!check.valid) {
      reject(new Error(check.error));
      return;
    }

    const type = mediaType || check.mediaType;
    const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || !uploadPreset) {
      reject(
        new Error(
          'Cloudinary configuration is missing. Check NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET.'
        )
      );
      return;
    }

    const endpointType = type === 'video' ? 'video' : 'image';
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', folder);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudName}/${endpointType}/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        const pct = Math.round((event.loaded / event.total) * 100);
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          resolve({
            url: data.secure_url,
            publicId: data.public_id,
            mediaType: data.resource_type === 'video' ? 'video' : 'image',
            width: data.width,
            height: data.height,
          });
        } else {
          const msg =
            data?.error?.message ||
            `Cloudinary ${endpointType} upload failed (HTTP ${xhr.status}).`;
          reject(new Error(msg));
        }
      } catch {
        reject(new Error(`Cloudinary returned an unexpected response (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error(`Network error while uploading ${endpointType} to Cloudinary.`));
    };

    xhr.send(formData);
  });
}

// Keep existing export name working for any legacy callers
export function uploadImageToCloudinary(file, onProgress) {
  return uploadMediaToCloudinary(file, { mediaType: 'image', onProgress });
}
