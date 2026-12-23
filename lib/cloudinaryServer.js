import crypto from 'node:crypto';

const AVATAR_FOLDER = 'onek/avatars';

export function getCloudinaryServerConfig() {
  const missing = [];
  if (!process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME) {
    missing.push('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME');
  }
  if (!process.env.CLOUDINARY_API_KEY) missing.push('CLOUDINARY_API_KEY');
  if (!process.env.CLOUDINARY_API_SECRET) missing.push('CLOUDINARY_API_SECRET');

  if (missing.length > 0) {
    const err = new Error(
      `Cloudinary server upload is not configured. Missing environment variable(s): ${missing.join(', ')}.`
    );
    err.statusCode = 503;
    throw err;
  }

  return {
    cloudName: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME.trim(),
    apiKey: process.env.CLOUDINARY_API_KEY.trim(),
    apiSecret: process.env.CLOUDINARY_API_SECRET.trim(),
  };
}

function signCloudinaryParams(params, apiSecret) {
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

/**
 * Inspects file content (magic bytes), NOT filename or MIME type.
 * Returns { ext, mime } for JPG, PNG, or WebP; otherwise null.
 */
export function sniffImageTypeFromBytes(buffer) {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: "RIFF" ???? "WEBP"
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

/**
 * Extract Cloudinary public_id ONLY if the URL belongs to our cloud and folder `onek/avatars`.
 */
export function extractAvatarPublicId(url, cloudName) {
  if (!url || typeof url !== 'string' || !cloudName) return null;
  const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`;
  if (!url.startsWith(prefix)) return null;

  let rest = url.slice(prefix.length);
  // Strip any transformation segments before version or folder
  const versionMatch = rest.match(/(?:^|\/)v\d+\/(.+)$/);
  if (versionMatch) {
    rest = versionMatch[1];
  } else {
    const folderIdx = rest.indexOf(`${AVATAR_FOLDER}/`);
    if (folderIdx === -1) return null;
    rest = rest.slice(folderIdx);
  }

  // Remove query string and file extension
  const clean = rest.split('?')[0].replace(/\.[a-zA-Z0-9]+$/, '');
  if (!clean.startsWith(`${AVATAR_FOLDER}/`)) return null;
  return clean;
}

/**
 * Upload an avatar buffer to Cloudinary folder `onek/avatars` using a signed server request.
 */
export async function uploadAvatarSigned(buffer, mimeType, userId) {
  const { cloudName, apiKey, apiSecret } = getCloudinaryServerConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `user_${userId}_${timestamp}_${crypto.randomBytes(4).toString('hex')}`;

  const paramsToSign = {
    folder: AVATAR_FOLDER,
    public_id: publicId,
    timestamp,
  };
  const signature = signCloudinaryParams(paramsToSign, apiSecret);

  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType });
  form.append('file', blob, `${publicId}`);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', AVATAR_FOLDER);
  form.append('public_id', publicId);
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: form,
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    const err = new Error(data?.error?.message || `Cloudinary avatar upload failed (HTTP ${res.status}).`);
    err.statusCode = 502;
    throw err;
  }

  return {
    url: data.secure_url,
    publicId: data.public_id,
  };
}

/**
 * Best-effort delete of an old Cloudinary avatar, strictly scoped to `onek/avatars`.
 * Never throws so callers do not fail the primary DB operation.
 */
export async function destroyOldAvatarIfOwned(oldUrl) {
  try {
    if (!oldUrl) return false;
    const { cloudName, apiKey, apiSecret } = getCloudinaryServerConfig();
    const publicId = extractAvatarPublicId(oldUrl, cloudName);
    if (!publicId) return false;

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams({ invalidate: 'true', public_id: publicId, timestamp }, apiSecret);

    const body = new URLSearchParams({
      public_id: publicId,
      api_key: apiKey,
      timestamp: String(timestamp),
      invalidate: 'true',
      signature,
    });

    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
    });
    return res.ok;
  } catch (err) {
    console.error('Best-effort old avatar delete failed:', err.message);
    return false;
  }
}
