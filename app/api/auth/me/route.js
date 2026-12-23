import { NextResponse } from 'next/server';
import { getCurrentUser, requireAuth } from '@/lib/auth';
import { getPool, sql } from '@/lib/db';
import { jsonError } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ user: null });
    }
    return NextResponse.json({ user });
  } catch (err) {
    console.error('Auth me error:', err.message);
    return jsonError('Failed to load session.', 500);
  }
}

async function handleProfileUpdate(request) {
  const { user, error } = await requireAuth(request);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const fullName = String(body.fullName || '').trim();
    const phone = String(body.phone || '').trim();

    if (fullName.length < 2 || fullName.length > 100) {
      return jsonError('Full name must be between 2 and 100 characters.', 400);
    }
    if (phone.length > 20) {
      return jsonError('Phone number must be 20 characters or fewer.', 400);
    }

    // Explicitly NEVER update or accept AvatarUrl from this endpoint
    const pool = await getPool();
    await pool
      .request()
      .input('UserID', sql.Int, user.UserID)
      .input('FullName', sql.NVarChar(100), fullName)
      .input('Phone', sql.NVarChar(20), phone || null)
      .query(`
        UPDATE dbo.Users
        SET FullName = @FullName, Phone = @Phone
        WHERE UserID = @UserID
      `);

    return NextResponse.json({
      user: { ...user, FullName: fullName, Phone: phone },
    });
  } catch (err) {
    console.error('Profile update error:', err.message);
    return jsonError('Unable to update profile.', 500);
  }
}

export async function PATCH(request) {
  return handleProfileUpdate(request);
}

export async function PUT(request) {
  return handleProfileUpdate(request);
}
