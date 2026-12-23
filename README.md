# ONE-K (K One Clothing) — Store Management System

A full-stack retail storefront, POS billing terminal, inventory control, returns/exchanges, and analytics system for **ONE-K (K One Clothing)** in Kurunegala, Sri Lanka.

## Tech Stack
- **Framework:** Next.js 16 (App Router, JavaScript only)
- **Styling & UI:** Tailwind CSS v4, `lucide-react`, Recharts
- **Backend:** Next.js Route Handlers (Node.js runtime)
- **Database:** Microsoft SQL Server (`mssql`) with shared `globalThis` connection pool and parameterized queries
- **Authentication:** `bcryptjs` + `jsonwebtoken` in HTTP-only cookies (`sameSite=lax`, `secure` in production)
- **Images:** Cloudinary unsigned upload preset (images only, ≤ 5 MB)

## Environment Setup
1. Copy `.env.example` to `.env.local` and fill in your credentials (never commit `.env.local`):
   - `DB_SERVER`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`, `DB_PORT`
   - `JWT_SECRET`
   - `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET`
   - `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the idempotent extension-table script (does **not** drop, recreate, or alter any existing tables):
   ```bash
   node scripts/run-extensions.mjs
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```

## Database Tables

### Existing Tables (untouched)
- `Roles`, `Users`, `Categories`, `Suppliers`, `Products`, `ProductVariants`, `Orders`, `OrderItems`, `InventoryLogs`, `ReturnsExchanges`

### New Extension Tables (`scripts/setup-extensions.sql`, `IF NOT EXISTS`)
| Table | Purpose |
|---|---|
| `ShopSettings` | Single-row store configuration: name, tagline, Kurunegala address, phone, email, opening hours, Bangkok story, 80 mm receipt footer, and role discount limits (`SupervisorMaxDiscountPct`, `CashierMaxDiscountPct`). |
| `OrderMeta` | 1-to-1 extension of `Orders`: delivery address/city/phone, notes, POS `CashTendered` for receipt reprints, and `StockRestoredAt` flag to ensure cancelled orders restore stock **exactly once**. Never stores card details. |
| `UserSecurity` | 1-to-1 extension of `Users`: `MustChangePassword` flag (forces admin/temp-password change on first login) and `PasswordChangedAt`. |
| `ReturnMeta` | 1-to-1 extension of `ReturnsExchanges`: `ReplacementVariantID` for atomic exchanges, `RequestedBy`, `ResolutionNote`, and `ProcessedAt`. |

## Seeding (Development Only)
The endpoint `POST /api/seed` is **disabled when `NODE_ENV === 'production'`** and only executes if **no Admin user exists and the `Products` table is empty**:
```bash
curl -X POST http://localhost:3000/api/seed
```
It creates:
- Default Admin: `admin@onek.lk` / `Admin@123` (hashed, `MustChangePassword = 1` so password change is required on first login)
- 4 Bangkok supplier records
- 8 sample products across all 7 categories with variants and initial `Stock-In` logs

## Roles & Permissions Matrix
Permissions are enforced inside **every** API route handler against the live database (`IsActive` and current `RoleName`), in addition to `proxy.js` redirects and UI guards:

| Area | Admin | Manager | Supervisor | Cashier | Customer |
|---|---|---|---|---|---|
| Users, roles, settings | Full | — | — | — | — |
| Products & pricing | Full | Full | View | View (no cost) | Browse |
| Inventory & adjustments | Full | Full | View | View | — |
| Suppliers | Full | Full | — | — | — |
| POS billing | Yes | Yes | Yes | Yes | — |
| POS discounts | Any | Any | Up to configured limit | Up to configured limit | — |
| Returns & exchanges | Approve | Approve | Approve | Request | Request (own orders) |
| Reports | All | Sales, stock, profit* | Cashier summaries | Own daily sales | — |

*\*Profit and purchase figures in reports are clearly labeled as estimates based on current `CostPrice`, since historical cost is not stored per transaction.*

## Key Business & Safety Rules
- **Server-authoritative totals:** Checkout and POS always recompute prices, discounts, and totals from SQL Server, ignoring client amounts.
- **Transactional integrity:** Checkout, POS sale, cancellation stock restore, restock, adjustments, return approval, and exchanges each run inside a single SQL transaction.
- **Oversell prevention:** Stock deduction uses conditional `UPDATE ProductVariants SET StockQty = StockQty - @qty WHERE VariantID = @id AND StockQty >= @qty`.
- **Card payments:** Simulated only — no card numbers, expiry dates, or CVV values are collected, stored, or logged.
- **Soft deactivation:** Products and users are deactivated (`IsActive = 0`) instead of deleted.
- **Time zone & currency:** LKR (`Rs. 1,250.00`), daily/weekly/monthly reports aligned to `Asia/Colombo`.

## Deployment Checklist
1. Set all environment variables from `.env.example` on your host (Vercel / Node server) with `NODE_ENV=production` and a strong random `JWT_SECRET`.
2. Ensure HTTPS is enabled so `secure` HTTP-only session cookies are sent by browsers.
3. Verify `scripts/setup-extensions.sql` has been applied to `OneKClothingDB`.
4. Confirm `POST /api/seed` returns `403` in production.
5. Run `npm run build && npm start`.
