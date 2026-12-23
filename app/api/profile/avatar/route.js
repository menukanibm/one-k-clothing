import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql } from '@/lib/db';
import { jsonError } from '@/lib/http';
import { MAX_AVATAR_SIZE_BYTES } from '@/lib/cloudinary';
import {
  destroyOldAvatarIfOwned,
  sniffImageTypeFromBytes,
  uploadAvatarSigned,
} from '@/lib/cloudinaryServer';

export const runtime = 'nodejs';

export async function POST(request) {
  const { user, error } = await requireAuth(request);
  if (error) return error;

  try {
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return jsonError('Please upload a multipart form with a file field named "file".', 400);
    }

    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return jsonError('No image file provided.', 400);
    }

    if (file.size <= 0) {
      return jsonError('Uploaded file is empty.', 400);
    }

    if (file.size > MAX_AVATAR_SIZE_BYTES) {
      return jsonError('Profile photo must be 2 MB or smaller.', 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    // Double-check actual byte length in case spoofed
    if (buffer.length > MAX_AVATAR_SIZE_BYTES) {
      return jsonError('Profile photo must be 2 MB or smaller.', 400);
    }

    // Validate actual file content by magic bytes (NOT filename or browser MIME type)
    const detected = sniffImageTypeFromBytes(buffer);
    if (!detected) {
      return jsonError(
        'Invalid file content. Only real JPG, PNG, or WebP images are allowed.',
        400
      );
    }

    const pool = await getPool();
    const prevRes = await pool
      .request()
      .input('UserID', sql.Int, user.UserID)
      .query('SELECT AvatarUrl FROM dbo.Users WHERE UserID = @UserID');
    const oldAvatarUrl = prevRes.recordset[0]?.AvatarUrl || null;

    // Signed server-side upload to Cloudinary folder `onek/avatars`
    const uploaded = await uploadAvatarSigned(buffer, detected.mime, user.UserID);

    // Save returned URL scoped strictly to session user ID
    await pool
      .request()
      .input('UserID', sql.Int, user.UserID)
      .input('AvatarUrl', sql.NVarChar(500), uploaded.url)
      .query('UPDATE dbo.Users SET AvatarUrl = @AvatarUrl WHERE UserID = @UserID');

    // Best-effort cleanup of old avatar (strictly inside `onek/avatars`; failure must not fail request)
    if (oldAvatarUrl && oldAvatarUrl !== uploaded.url) {
      await destroyOldAvatarIfOwned(oldAvatarUrl);
    }

    return NextResponse.json({
      avatarUrl: uploaded.url,
      user: { ...user, AvatarUrl: uploaded.url },
    });
  } catch (err) {
    console.error('Avatar POST error:', err.message);
    return jsonError(err.message || 'Unable to upload profile photo.', err.statusCode || 500);
  }
}

export async function DELETE(request) {
  const { user, error } = await requireAuth(request);
  if (error) return error;

  try {
    const pool = await getPool();
    const prevRes = await pool
      .request()
      .input('UserID', sql.Int, user.UserID)
      .query('SELECT AvatarUrl FROM dbo.Users WHERE UserID = @UserID');
    const oldAvatarUrl = prevRes.recordset[0]?.AvatarUrl || null;

    await pool
      .request()
      .input('UserID', sql.Int, user.UserID)
      .query('UPDATE dbo.Users SET AvatarUrl = NULL WHERE UserID = @UserID');

    if (oldAvatarUrl) {
      await destroyOldAvatarIfOwned(oldAvatarUrl);
    }

    return NextResponse.json({
      avatarUrl: null,
      user: { ...user, AvatarUrl: null },
    });
  } catch (err) {
    console.error('Avatar DELETE error:', err.message);
    return jsonError('Unable to remove profile photo.', 500);
  }
}
