import { NextResponse } from 'next/server';
import { getCurrentUser, requireAuth } from '@/lib/auth';
import { getPool, sql } from '@/lib/db';
import { PERMISSIONS, isStaffRole } from '@/lib/permissions';
import { getPublicSettings, getShopSettings } from '@/lib/settings';
import { jsonError } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  try {
    const user = await getCurrentUser(request);
    const settings = await getShopSettings();
    if (user && isStaffRole(user.RoleName)) {
      return NextResponse.json({ settings });
    }
    return NextResponse.json({ settings: getPublicSettings(settings) });
  } catch (err) {
    console.error('Settings GET error:', err.message);
    return jsonError('Failed to load settings.', 500);
  }
}

export async function PUT(request) {
  const { user, error } = await requireAuth(request, PERMISSIONS.MANAGE_SETTINGS);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const storeName = String(body.StoreName || 'ONE-K (K One Clothing)').trim().slice(0, 120);
    const tagline = String(body.Tagline || '').trim().slice(0, 200);
    const address = String(body.Address || '').trim().slice(0, 255);
    const phone = String(body.Phone || '').trim().slice(0, 40);
    const email = String(body.Email || '').trim().slice(0, 120);
    const openingHours = String(body.OpeningHours || '').trim().slice(0, 120);
    const bangkokStory = String(body.BangkokStory || '').trim();
    const receiptFooter = String(body.ReceiptFooter || '').trim().slice(0, 255);
    const supervisorPct = Math.min(100, Math.max(0, Number(body.SupervisorMaxDiscountPct ?? 20)));
    const cashierPct = Math.min(100, Math.max(0, Number(body.CashierMaxDiscountPct ?? 10)));

    if (!storeName || !address) {
      return jsonError('Store name and address are required.', 400);
    }

    const pool = await getPool();
    const res = await pool
      .request()
      .input('StoreName', sql.NVarChar(120), storeName)
      .input('Tagline', sql.NVarChar(200), tagline)
      .input('Address', sql.NVarChar(255), address)
      .input('Phone', sql.NVarChar(40), phone)
      .input('Email', sql.NVarChar(120), email)
      .input('OpeningHours', sql.NVarChar(120), openingHours)
      .input('BangkokStory', sql.NVarChar(sql.MAX), bangkokStory)
      .input('ReceiptFooter', sql.NVarChar(255), receiptFooter)
      .input('SupervisorMaxDiscountPct', sql.Decimal(5, 2), supervisorPct)
      .input('CashierMaxDiscountPct', sql.Decimal(5, 2), cashierPct)
      .input('UpdatedBy', sql.Int, user.UserID)
      .query(`
        IF EXISTS (SELECT 1 FROM dbo.ShopSettings WHERE SettingID = 1)
          UPDATE dbo.ShopSettings
          SET StoreName = @StoreName,
              Tagline = @Tagline,
              Address = @Address,
              Phone = @Phone,
              Email = @Email,
              OpeningHours = @OpeningHours,
              BangkokStory = @BangkokStory,
              ReceiptFooter = @ReceiptFooter,
              SupervisorMaxDiscountPct = @SupervisorMaxDiscountPct,
              CashierMaxDiscountPct = @CashierMaxDiscountPct,
              UpdatedBy = @UpdatedBy,
              UpdatedAt = GETDATE()
          WHERE SettingID = 1;
        ELSE
          INSERT INTO dbo.ShopSettings (SettingID, StoreName, Tagline, Address, Phone, Email, OpeningHours, BangkokStory, ReceiptFooter, SupervisorMaxDiscountPct, CashierMaxDiscountPct, UpdatedBy)
          VALUES (1, @StoreName, @Tagline, @Address, @Phone, @Email, @OpeningHours, @BangkokStory, @ReceiptFooter, @SupervisorMaxDiscountPct, @CashierMaxDiscountPct, @UpdatedBy);
        SELECT * FROM dbo.ShopSettings WHERE SettingID = 1;
      `);

    return NextResponse.json({ settings: res.recordset[0] });
  } catch (err) {
    console.error('Settings PUT error:', err.message);
    return jsonError('Failed to save settings.', 500);
  }
}
