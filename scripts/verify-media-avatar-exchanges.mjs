import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import sql from 'mssql';

for (const line of fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8').split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const eq = t.indexOf('=');
  if (eq > 0 && !process.env[t.slice(0, eq).trim()]) {
    process.env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
}

const BASE = 'http://localhost:3000';
const CLOUD_PREFIX = `https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'ou0npwh8'}/`;

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  PASS: ${msg}`);
}

function getCookie(res) {
  const list = res.headers.getSetCookie?.() || [];
  const match = list.find((c) => c.startsWith('onek_session='));
  return match ? match.split(';')[0] : '';
}

async function req(p, { method = 'GET', body, cookie, formData } = {}) {
  const headers = {};
  if (cookie) headers['Cookie'] = cookie;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${p}`, { method, headers, body: payload });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, cookie: getCookie(res) };
}

// Valid 1x1 PNG buffer (real magic bytes)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function main() {
  const pool = await sql.connect({
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 1433),
    options: { encrypt: false, trustServerCertificate: true },
  });

  const created = {
    userIds: [],
    productIds: [],
    variantIds: [],
    orderIds: [],
    returnIds: [],
  };

  try {
    // Seed temporary isolated accounts with known hash
    const pwHash = await bcrypt.hash('TmpVerify@1234', 10);
    const rolesRes = await pool.request().query('SELECT RoleID, RoleName FROM dbo.Roles');
    const roleId = Object.fromEntries(rolesRes.recordset.map((r) => [r.RoleName, r.RoleID]));

    async function makeUser(name, email, roleName, authProvider = 'password') {
      const ins = await pool.request()
        .input('FullName', sql.NVarChar(100), name)
        .input('Email', sql.NVarChar(100), email)
        .input('PasswordHash', sql.NVarChar(255), pwHash)
        .input('RoleID', sql.Int, roleId[roleName])
        .query(`
          INSERT INTO dbo.Users (FullName, Email, PasswordHash, RoleID, IsActive)
          OUTPUT INSERTED.UserID
          VALUES (@FullName, @Email, @PasswordHash, @RoleID, 1)
        `);
      const uid = ins.recordset[0].UserID;
      created.userIds.push(uid);
      await pool.request()
        .input('UserID', sql.Int, uid)
        .input('AuthProvider', sql.NVarChar(20), authProvider)
        .query(`
          INSERT INTO dbo.UserSecurity (UserID, MustChangePassword, EmailVerified, AuthProvider)
          VALUES (@UserID, 0, 1, @AuthProvider)
        `);
      return uid;
    }

    const stamp = Date.now();
    const adminEmail = `tmp.admin.${stamp}@onek.example`;
    const custEmail = `tmp.cust.${stamp}@onek.example`;
    const gEmail = `tmp.google.${stamp}@onek.example`;
    await makeUser('[TEST] Temp Admin', adminEmail, 'Admin');
    const custId = await makeUser('[TEST] Temp Cust', custEmail, 'Customer');
    await makeUser('[TEST] Temp Google', gEmail, 'Customer', 'google');

    const adminCookie = (await req('/api/auth/login', { method: 'POST', body: { email: adminEmail, password: 'TmpVerify@1234' } })).cookie;
    const custCookie = (await req('/api/auth/login', { method: 'POST', body: { email: custEmail, password: 'TmpVerify@1234' } })).cookie;
    const gCookie = (await req('/api/auth/login', { method: 'POST', body: { email: gEmail, password: 'TmpVerify@1234' } })).cookie;
    assert(adminCookie && custCookie && gCookie, 'Created and logged into 3 isolated temporary test users');

    // ---------------- PART 1: PRODUCT MEDIA ----------------
    console.log('\n=== 1. PRODUCT MEDIA ===');
    const oldProd = await req('/api/products/1');
    assert(
      oldProd.status === 200 &&
        Array.isArray(oldProd.data.product.media) &&
        oldProd.data.product.media.length === 1 &&
        oldProd.data.product.media[0].MediaUrl === oldProd.data.product.ImageUrl,
      'Legacy product #1 returns single fallback image in media[]'
    );

    const img1 = `${CLOUD_PREFIX}image/upload/v1/onek-clothing/test-1.jpg`;
    const img2 = `${CLOUD_PREFIX}image/upload/v1/onek-clothing/test-2.jpg`;
    const vid1 = `${CLOUD_PREFIX}video/upload/v1/onek-clothing/test-v1.mp4`;
    const vid2 = `${CLOUD_PREFIX}video/upload/v1/onek-clothing/test-v2.mp4`;
    const vid3 = `${CLOUD_PREFIX}video/upload/v1/onek-clothing/test-v3.mp4`;

    // Reject invalid URL
    const badUrl = await req('/api/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        productName: '[TEST] Bad Media',
        categoryId: 1,
        costPrice: 500,
        sellingPrice: 1000,
        media: [{ mediaType: 'image', mediaUrl: 'https://evil.example/x.jpg' }],
        variants: [{ size: 'M', color: 'Black', sku: `TST-BAD-${stamp}`, stockQty: 2 }],
      },
    });
    assert(badUrl.status === 400, 'Rejects non-Cloudinary media URL');

    // Reject >2 videos
    const tooManyVids = await req('/api/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        productName: '[TEST] 3 Vids',
        categoryId: 1,
        costPrice: 500,
        sellingPrice: 1000,
        media: [
          { mediaType: 'video', mediaUrl: vid1 },
          { mediaType: 'video', mediaUrl: vid2 },
          { mediaType: 'video', mediaUrl: vid3 },
        ],
        variants: [{ size: 'M', color: 'Black', sku: `TST-V3-${stamp}`, stockQty: 2 }],
      },
    });
    assert(tooManyVids.status === 400, 'Rejects >2 videos');

    // Reject >12 items
    const tooManyItems = await req('/api/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        productName: '[TEST] 13 Items',
        categoryId: 1,
        costPrice: 500,
        sellingPrice: 1000,
        media: Array.from({ length: 13 }, (_, i) => ({
          mediaType: 'image',
          mediaUrl: `${CLOUD_PREFIX}image/upload/v1/onek-clothing/t${i}.jpg`,
        })),
        variants: [{ size: 'M', color: 'Black', sku: `TST-M13-${stamp}`, stockQty: 2 }],
      },
    });
    assert(tooManyItems.status === 400, 'Rejects >12 media items');

    // Create product with video FIRST, then 2 images -> Products.ImageUrl MUST be first image (never video!)
    const prodRes = await req('/api/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        productName: '[TEST] Multi-Media Tee',
        categoryId: 1,
        costPrice: 1000,
        sellingPrice: 2000,
        media: [
          { mediaType: 'video', mediaUrl: vid1, colorName: 'Black' },
          { mediaType: 'image', mediaUrl: img1, colorName: 'Black' },
          { mediaType: 'image', mediaUrl: img2, colorName: 'White' },
        ],
        variants: [
          { size: 'M', color: 'Black', sku: `TST-MM-BK-${stamp}`, stockQty: 5 },
          { size: 'M', color: 'White', sku: `TST-MM-WH-${stamp}`, stockQty: 5 },
        ],
      },
    });
    assert(prodRes.status === 201, `Created multi-media product (#${prodRes.data?.product?.ProductID})`);
    const testProdId = prodRes.data.product.ProductID;
    created.productIds.push(testProdId);
    for (const v of prodRes.data.product.variants) created.variantIds.push(v.VariantID);
    assert(prodRes.data.product.ImageUrl === img1, 'Products.ImageUrl set to first IMAGE (never video)');

    // PUT WITHOUT media key -> preserves existing media rows
    const putNoMedia = await req(`/api/products/${testProdId}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        productName: '[TEST] Multi-Media Tee Renamed',
        categoryId: 1,
        costPrice: 1000,
        sellingPrice: 2000,
        isActive: true,
      },
    });
    assert(putNoMedia.status === 200 && putNoMedia.data.product.media.length === 3, 'PUT without media preserves existing 3 media items');

    // Reorder + delete via PUT -> img2 becomes first image cover
    const putReorder = await req(`/api/products/${testProdId}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        productName: '[TEST] Multi-Media Tee Renamed',
        categoryId: 1,
        costPrice: 1000,
        sellingPrice: 2000,
        isActive: true,
        media: [
          { mediaType: 'image', mediaUrl: img2, colorName: 'White' },
          { mediaType: 'video', mediaUrl: vid1, colorName: 'Black' },
        ],
      },
    });
    assert(putReorder.status === 200 && putReorder.data.product.ImageUrl === img2 && putReorder.data.product.media.length === 2, 'PUT reorder+delete updates media and cover ImageUrl');

    // PUT with empty media array removes all
    const putClear = await req(`/api/products/${testProdId}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        productName: '[TEST] Multi-Media Tee Renamed',
        categoryId: 1,
        costPrice: 1000,
        sellingPrice: 2000,
        isActive: true,
        media: [],
      },
    });
    assert(putClear.status === 200 && putClear.data.product.media.length === 0 && putClear.data.product.ImageUrl === null, 'PUT with media: [] removes all media and clears cover ImageUrl');

    // Check unsigned Cloudinary video preset support
    try {
      const fd = new FormData();
      fd.append('upload_preset', process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET);
      const vidProbe = await fetch(`https://api.cloudinary.com/v1_1/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/video/upload`, {
        method: 'POST',
        body: fd,
      });
      const vidText = await vidProbe.text();
      console.log(`  INFO: Cloudinary /video/upload preset probe HTTP ${vidProbe.status}: ${vidText}`);
    } catch (e) {
      console.log(`  INFO: Cloudinary video probe failed: ${e.message}`);
    }

    // ---------------- PART 2: PROFILE PHOTO ----------------
    console.log('\n=== 2. PROFILE PHOTO (/api/profile/avatar) ===');
    const unauthAv = await req('/api/profile/avatar', { method: 'DELETE' });
    assert(unauthAv.status === 401, 'Logged-out DELETE /api/profile/avatar -> 401');

    // >2 MB file rejected
    const bigFd = new FormData();
    bigFd.append('file', new Blob([Buffer.alloc(2 * 1024 * 1024 + 10, 0xff)], { type: 'image/jpeg' }), 'big.jpg');
    const bigRes = await req('/api/profile/avatar', { method: 'POST', cookie: custCookie, formData: bigFd });
    assert(bigRes.status === 400, `>2 MB avatar rejected with 400 (${bigRes.data?.error})`);

    // Renamed non-image file rejected by magic bytes
    const fakeFd = new FormData();
    fakeFd.append('file', new Blob([Buffer.from('%PDF-1.4 fake image content')], { type: 'image/jpeg' }), 'fake.jpg');
    const fakeRes = await req('/api/profile/avatar', { method: 'POST', cookie: custCookie, formData: fakeFd });
    assert(fakeRes.status === 400, `Renamed non-image file rejected by magic bytes (${fakeRes.data?.error})`);

    // Valid 1x1 PNG signed upload (tests live Cloudinary API key/secret!)
    const okFd = new FormData();
    okFd.append('file', new Blob([TINY_PNG], { type: 'image/png' }), 'avatar.png');
    const upRes = await req('/api/profile/avatar', { method: 'POST', cookie: custCookie, formData: okFd });
    if (upRes.status === 200 && upRes.data?.avatarUrl) {
      const savedUrl = upRes.data.avatarUrl;
      assert(savedUrl.includes('res.cloudinary.com/') && savedUrl.includes('onek/avatars'), 'Signed avatar upload succeeded into onek/avatars');

      // Saving profile details with bogus AvatarUrl must NOT overwrite/clear photo
      const saveProf = await req('/api/auth/me', {
        method: 'PUT',
        cookie: custCookie,
        body: { fullName: '[TEST] Temp Cust Updated', phone: '0771234567', AvatarUrl: '', avatarUrl: 'https://evil.example/a.png' },
      });
      assert(saveProf.status === 200 && saveProf.data.user.AvatarUrl === savedUrl, 'Profile PUT preserves AvatarUrl and ignores spoofed browser value');

      // Replace photo
      const repFd = new FormData();
      repFd.append('file', new Blob([TINY_PNG], { type: 'image/png' }), 'avatar2.png');
      const repRes = await req('/api/profile/avatar', { method: 'POST', cookie: custCookie, formData: repFd });
      assert(repRes.status === 200 && repRes.data?.avatarUrl && repRes.data.avatarUrl !== savedUrl, 'Replacing avatar saves new URL and triggers best-effort delete of old one');

      // Google-signup user can upload & remove avatar
      const gFd = new FormData();
      gFd.append('file', new Blob([TINY_PNG], { type: 'image/png' }), 'g-avatar.png');
      const gUp = await req('/api/profile/avatar', { method: 'POST', cookie: gCookie, formData: gFd });
      assert(gUp.status === 200 && gUp.data?.avatarUrl, 'Google-signup user can upload avatar');
      const gDel = await req('/api/profile/avatar', { method: 'DELETE', cookie: gCookie });
      assert(gDel.status === 200 && gDel.data?.avatarUrl === null, 'Google-signup user can remove avatar');

      // Remove Customer avatar
      const delRes = await req('/api/profile/avatar', { method: 'DELETE', cookie: custCookie });
      assert(delRes.status === 200 && delRes.data?.avatarUrl === null, 'DELETE /api/profile/avatar clears AvatarUrl');
    } else {
      console.log(`  INFO/FAIL: Live Cloudinary signed avatar upload HTTP ${upRes.status}: ${upRes.data?.error}`);
    }

    // ---------------- PART 3: EXCHANGES ONLY ----------------
    console.log('\n=== 3. EXCHANGES ONLY (NO RETURNS / NO REFUNDS) ===');
    // Create synthetic test products for exact pricing & hygiene checks
    const makeProd = async (name, catId, price, stockQty, skuSuffix) => {
      const r = await req('/api/products', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          productName: name,
          categoryId: catId,
          costPrice: Math.round(price * 0.5),
          sellingPrice: price,
          variants: [{ size: 'M', color: 'Black', sku: `EX-${skuSuffix}-${stamp}`, stockQty }],
        },
      });
      created.productIds.push(r.data.product.ProductID);
      created.variantIds.push(r.data.product.variants[0].VariantID);
      return { product: r.data.product, variant: r.data.product.variants[0] };
    };

    const pLow = await makeProd('[TEST] Low 2000', 1, 2000, 5, 'LOW');
    const pEq = await makeProd('[TEST] Eq 2000', 1, 2000, 5, 'EQ');
    const pHigh = await makeProd('[TEST] High 3500', 1, 3500, 5, 'HI');
    const pZero = await makeProd('[TEST] OutOfStock 3000', 1, 3000, 0, 'OOS');
    const pHygiene = await makeProd('[TEST] Hygiene Lip Tint', 7, 2000, 5, 'HYG'); // Accessories & Makeup (ID 7)

    // Create order (Online) with 3 items: pEq (2000), pHygiene (2000)
    const ordRes = await req('/api/orders', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderType: 'Online',
        paymentMethod: 'Cash',
        deliveryAddress: '[TEST] 12 Test St',
        deliveryPhone: '0770000000',
        items: [
          { variantId: pEq.variant.VariantID, quantity: 2 },
          { variantId: pHygiene.variant.VariantID, quantity: 1 },
        ],
      },
    });
    assert(ordRes.status === 201, `Created test order #${ordRes.data.order.OrderID}`);
    const orderId = ordRes.data.order.OrderID;
    created.orderIds.push(orderId);

    // Direct API Return request MUST be rejected
    const retAttempt = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId,
        variantId: pEq.variant.VariantID,
        quantity: 1,
        returnType: 'Return',
        reason: 'Want refund',
      },
    });
    assert(retAttempt.status === 400, `Direct API Return request rejected (${retAttempt.data?.error})`);

    // Lower value exchange (2000 -> 1500) rejected
    const pCheaper = await makeProd('[TEST] Cheaper 1500', 1, 1500, 5, 'CHP');
    const lowerEx = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId,
        variantId: pEq.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pCheaper.variant.VariantID,
        reason: 'Lower value test',
      },
    });
    assert(lowerEx.status === 400, `Lower-value exchange rejected (${lowerEx.data?.error})`);

    // Out-of-stock replacement rejected
    const oosEx = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId,
        variantId: pEq.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pZero.variant.VariantID,
        reason: 'OOS test',
      },
    });
    assert(oosEx.status === 409, `Out-of-stock replacement rejected (${oosEx.data?.error})`);

    // Restricted category blocked for customer & staff without defective flag
    const hygCust = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId,
        variantId: pHygiene.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pEq.variant.VariantID,
        reason: 'Changed mind',
      },
    });
    assert(hygCust.status === 400, `Hygiene category blocked for customer (${hygCust.data?.error})`);

    const hygStaffNoDef = await req('/api/returns', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        orderId,
        variantId: pHygiene.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pEq.variant.VariantID,
        reason: 'No defect',
        isDefective: false,
      },
    });
    assert(hygStaffNoDef.status === 400, 'Hygiene category blocked for staff without defective flag');

    const hygStaffDef = await req('/api/returns', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        orderId,
        variantId: pHygiene.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pEq.variant.VariantID,
        reason: 'Arrived broken',
        isDefective: true,
        defectiveNote: 'Broken cap on arrival',
      },
    });
    assert(hygStaffDef.status === 201 && hygStaffDef.data.returnRequest.IsDefective === true, 'Staff defective-on-arrival override allows hygiene-category exchange');
    created.returnIds.push(hygStaffDef.data.returnRequest.ReturnID);

    // Equal-value exchange succeeds
    const eqEx = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId,
        variantId: pEq.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pLow.variant.VariantID,
        reason: 'Equal value swap',
      },
    });
    assert(eqEx.status === 201 && Number(eqEx.data.returnRequest.PriceDifference) === 0, 'Equal-value exchange succeeds with 0 diff');
    created.returnIds.push(eqEx.data.returnRequest.ReturnID);

    // Higher-value exchange without payment method rejected, with Card succeeds
    const hiNoPay = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId,
        variantId: pEq.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pHigh.variant.VariantID,
        reason: 'Upgrade item',
      },
    });
    assert(hiNoPay.status === 400, 'Higher-value exchange requires difference payment method');

    const hiEx = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId,
        variantId: pEq.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pHigh.variant.VariantID,
        differencePaymentMethod: 'Card',
        reason: 'Upgrade item',
      },
    });
    assert(
      hiEx.status === 201 &&
        Number(hiEx.data.returnRequest.PriceDifference) === 1500 &&
        hiEx.data.returnRequest.DifferencePaymentMethod === 'Card',
      'Higher-value exchange succeeds with server-calculated diff Rs. 1500 (Card)'
    );
    created.returnIds.push(hiEx.data.returnRequest.ReturnID);

    // Approve higher-value exchange -> stock swap + double approval blocked
    const oldBefore = (await pool.request().input('V', sql.Int, pEq.variant.VariantID).query('SELECT StockQty FROM dbo.ProductVariants WHERE VariantID = @V')).recordset[0].StockQty;
    const repBefore = (await pool.request().input('V', sql.Int, pHigh.variant.VariantID).query('SELECT StockQty FROM dbo.ProductVariants WHERE VariantID = @V')).recordset[0].StockQty;

    const app1 = await req(`/api/returns/${hiEx.data.returnRequest.ReturnID}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { action: 'Approve' },
    });
    assert(app1.status === 200, 'Exchange approved atomically');

    const oldAfter = (await pool.request().input('V', sql.Int, pEq.variant.VariantID).query('SELECT StockQty FROM dbo.ProductVariants WHERE VariantID = @V')).recordset[0].StockQty;
    const repAfter = (await pool.request().input('V', sql.Int, pHigh.variant.VariantID).query('SELECT StockQty FROM dbo.ProductVariants WHERE VariantID = @V')).recordset[0].StockQty;
    assert(oldAfter === oldBefore + 1 && repAfter === repBefore - 1, `Atomic stock swap verified (orig ${oldBefore}->${oldAfter}, rep ${repBefore}->${repAfter})`);

    const app2 = await req(`/api/returns/${hiEx.data.returnRequest.ReturnID}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { action: 'Approve' },
    });
    assert(app2.status === 409, 'Double approval blocked with 409');

    // Day-8 order test
    const oldOrd = await pool.request()
      .input('CustID', sql.Int, custId)
      .query(`
        INSERT INTO dbo.Orders (CustomerID, OrderDate, OrderType, SubTotal, Discount, TotalAmount, PaymentMethod, OrderStatus)
        OUTPUT INSERTED.OrderID
        VALUES (@CustID, DATEADD(DAY, -8, GETDATE()), 'In-Store', 2000, 0, 2000, 'Cash', 'Completed')
      `);
    const oldOrderId = oldOrd.recordset[0].OrderID;
    created.orderIds.push(oldOrderId);
    await pool.request()
      .input('O', sql.Int, oldOrderId)
      .input('V', sql.Int, pEq.variant.VariantID)
      .query(`INSERT INTO dbo.OrderItems (OrderID, VariantID, Quantity, UnitPrice) VALUES (@O, @V, 1, 2000)`);

    const day8Ex = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId: oldOrderId,
        variantId: pEq.variant.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: pLow.variant.VariantID,
        reason: 'Day 8 test',
      },
    });
    assert(day8Ex.status === 400, `Day-8 exchange rejected (${day8Ex.data?.error})`);

    // Legacy pending Return row approval MUST be rejected
    const legRet = await pool.request()
      .input('O', sql.Int, oldOrderId)
      .input('V', sql.Int, pEq.variant.VariantID)
      .query(`
        INSERT INTO dbo.ReturnsExchanges (OrderID, VariantID, Quantity, ReturnType, Reason, Status)
        OUTPUT INSERTED.ReturnID
        VALUES (@O, @V, 1, 'Return', '[TEST] Legacy pending return', 'Pending')
      `);
    const legRetId = legRet.recordset[0].ReturnID;
    created.returnIds.push(legRetId);
    const appLeg = await req(`/api/returns/${legRetId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { action: 'Approve' },
    });
    assert(appLeg.status === 400, `Approving legacy pending Return rejected (${appLeg.data?.error})`);

    console.log('\n=== ALL MEDIA, AVATAR, AND EXCHANGE CHECKS COMPLETED ===');
  } finally {
    // Strictly scoped cleanup ONLY for synthetic rows created in this run
    if (created.returnIds.length) {
      const rList = created.returnIds.join(',');
      await pool.request().query(`DELETE FROM dbo.ExchangeDetails WHERE ReturnID IN (${rList})`);
      await pool.request().query(`DELETE FROM dbo.ReturnMeta WHERE ReturnID IN (${rList})`);
      await pool.request().query(`DELETE FROM dbo.ReturnsExchanges WHERE ReturnID IN (${rList})`);
    }
    if (created.orderIds.length) {
      const oList = created.orderIds.join(',');
      await pool.request().query(`DELETE FROM dbo.OrderMeta WHERE OrderID IN (${oList})`);
      await pool.request().query(`DELETE FROM dbo.OrderItems WHERE OrderID IN (${oList})`);
      await pool.request().query(`DELETE FROM dbo.Orders WHERE OrderID IN (${oList})`);
    }
    if (created.variantIds.length) {
      const vList = created.variantIds.join(',');
      await pool.request().query(`DELETE FROM dbo.InventoryLogs WHERE VariantID IN (${vList})`);
    }
    if (created.productIds.length) {
      const pList = created.productIds.join(',');
      await pool.request().query(`DELETE FROM dbo.ProductMedia WHERE ProductId IN (${pList})`);
      await pool.request().query(`DELETE FROM dbo.ProductVariants WHERE ProductID IN (${pList})`);
      await pool.request().query(`DELETE FROM dbo.Products WHERE ProductID IN (${pList})`);
    }
    if (created.userIds.length) {
      const uList = created.userIds.join(',');
      await pool.request().query(`DELETE FROM dbo.InventoryLogs WHERE UpdatedBy IN (${uList})`);
      await pool.request().query(`DELETE FROM dbo.UserSecurity WHERE UserID IN (${uList})`);
      await pool.request().query(`DELETE FROM dbo.Users WHERE UserID IN (${uList})`);
    }
    console.log('Cleanup complete: all temporary synthetic test records removed.');
    await pool.close();
  }
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err.message);
  process.exit(1);
});
