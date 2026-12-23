import { getPool } from '@/lib/db';

const DEFAULT_SETTINGS = {
  SettingID: 1,
  StoreName: 'ONE-K (K One Clothing)',
  Tagline: 'Curated in Bangkok · Styled for Kurunegala',
  Address: 'No. 42, Colombo Road, Kurunegala, Sri Lanka',
  Phone: '+94 37 222 0000',
  Email: 'hello@onek.lk',
  OpeningHours: 'Mon – Sun: 9:30 AM – 8:30 PM',
  BangkokStory:
    "Every season our buying team travels to Bangkok's leading fashion hubs—from Pratunam to Chatuchak and Platinum—to hand-pick silhouettes, fabrics, footwear, and finishing accessories designed for Sri Lanka's warm climate and modern wardrobe.",
  ReceiptFooter: 'Thank you for shopping at ONE-K! Imported from Bangkok.',
  SupervisorMaxDiscountPct: 20,
  CashierMaxDiscountPct: 10,
};

export async function getShopSettings() {
  try {
    const pool = await getPool();
    const res = await pool.request().query(`
      SELECT TOP 1
        SettingID,
        StoreName,
        Tagline,
        Address,
        Phone,
        Email,
        OpeningHours,
        BangkokStory,
        ReceiptFooter,
        SupervisorMaxDiscountPct,
        CashierMaxDiscountPct,
        UpdatedAt
      FROM dbo.ShopSettings
      WHERE SettingID = 1
    `);
    if (res.recordset[0]) {
      return {
        ...DEFAULT_SETTINGS,
        ...res.recordset[0],
        SupervisorMaxDiscountPct: Number(res.recordset[0].SupervisorMaxDiscountPct ?? 20),
        CashierMaxDiscountPct: Number(res.recordset[0].CashierMaxDiscountPct ?? 10),
      };
    }
    return DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function getPublicSettings(settings = DEFAULT_SETTINGS) {
  return {
    StoreName: settings.StoreName,
    Tagline: settings.Tagline,
    Address: settings.Address,
    Phone: settings.Phone,
    Email: settings.Email,
    OpeningHours: settings.OpeningHours,
    BangkokStory: settings.BangkokStory,
    ReceiptFooter: settings.ReceiptFooter,
  };
}
