// Comprehensive live API, RBAC, and transactional test suite for ONE-K
// Marks all created test records with [TEST] and prints exact IDs for transparency.

const BASE = 'http://localhost:3000';

function getCookie(res) {
  const setCookie = res.headers.getSetCookie?.() || [];
  const match = setCookie.find((c) => c.startsWith('onek_session='));
  return match ? match.split(';')[0] : '';
}

async function req(path, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers['Cookie'] = cookie;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data, cookie: getCookie(res) };
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
  console.log(`  PASS: ${msg}`);
}

async function main() {
  const createdRecords = { users: [], orders: [], returns: [] };

  console.log('\n1. Checking seed idempotency & unauthenticated guards...');
  const reseed = await req('/api/seed', { method: 'POST' });
  assert(reseed.status === 409, `Second POST /api/seed blocked with 409 (got ${reseed.status})`);

  const unauthUsers = await req('/api/users');
  assert(unauthUsers.status === 401, `Unauth GET /api/users -> 401 (got ${unauthUsers.status})`);
  const unauthOrders = await req('/api/orders');
  assert(unauthOrders.status === 401, `Unauth GET /api/orders -> 401 (got ${unauthOrders.status})`);
  const unauthReports = await req('/api/reports');
  assert(unauthReports.status === 401, `Unauth GET /api/reports -> 401 (got ${unauthReports.status})`);

  console.log('\n2. Admin login & public catalog CostPrice leak check...');
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@onek.lk', password: 'Admin@123' },
  });
  assert(adminLogin.status === 200 && adminLogin.cookie, 'Admin login succeeds with HTTP-only cookie');
  assert(adminLogin.data.user.MustChangePassword === true, 'Admin flagged MustChangePassword=true on first login');
  const adminCookie = adminLogin.cookie;

  const publicProds = await req('/api/products?limit=2');
  assert(publicProds.status === 200 && publicProds.data.products.length > 0, 'Public catalog returns seeded products');
  assert(publicProds.data.products[0].CostPrice === undefined, 'Public catalog NEVER exposes CostPrice');

  const adminProds = await req('/api/products?limit=2', { cookie: adminCookie });
  assert(adminProds.data.products[0].CostPrice !== undefined, 'Admin sees CostPrice in products API');

  // Create test accounts for other 4 roles (use deterministic emails so re-runs skip cleanly)
  console.log('\n3. Ensuring test accounts exist for Manager, Supervisor, Cashier, Customer...');
  const usersList = await req('/api/users', { cookie: adminCookie });
  const roleIdByName = {};
  for (const r of usersList.data.roles) roleIdByName[r.RoleName] = r.RoleID;

  async function ensureUser(name, email, roleName, password) {
    const existing = usersList.data.users.find((u) => u.Email.toLowerCase() === email.toLowerCase());
    if (existing) return existing.UserID;
    const c = await req('/api/users', {
      method: 'POST',
      cookie: adminCookie,
      body: { fullName: name, email, phone: '0770000000', roleId: roleIdByName[roleName], password, mustChangePassword: false },
    });
    assert(c.status === 201, `Created ${roleName} test account (${email})`);
    createdRecords.users.push({ id: c.data.user.UserID, email, role: roleName });
    return c.data.user.UserID;
  }

  await ensureUser('[TEST] Manager', 'test.manager@onek.lk', 'Manager', 'TestPass@123');
  await ensureUser('[TEST] Supervisor', 'test.supervisor@onek.lk', 'Supervisor', 'TestPass@123');
  await ensureUser('[TEST] Cashier', 'test.cashier@onek.lk', 'Cashier', 'TestPass@123');

  // Customer via public self-registration (verify it forces Customer role even if spoofed)
  let custCookie = '';
  const custLoginTry = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'test.customer@onek.lk', password: 'TestPass@123' },
  });
  if (custLoginTry.status === 200) {
    custCookie = custLoginTry.cookie;
  } else {
    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: { fullName: '[TEST] Customer', email: 'test.customer@onek.lk', phone: '0771112222', password: 'TestPass@123', roleId: 1, role: 'Admin' },
    });
    assert(reg.status === 201 && reg.data.user.RoleName === 'Customer', 'Self-registration forces Customer role even with spoofed roleId');
    createdRecords.users.push({ id: reg.data.user.UserID, email: 'test.customer@onek.lk', role: 'Customer' });
    custCookie = reg.cookie;
  }

  const mgrCookie = (await req('/api/auth/login', { method: 'POST', body: { email: 'test.manager@onek.lk', password: 'TestPass@123' } })).cookie;
  const supCookie = (await req('/api/auth/login', { method: 'POST', body: { email: 'test.supervisor@onek.lk', password: 'TestPass@123' } })).cookie;
  const cashCookie = (await req('/api/auth/login', { method: 'POST', body: { email: 'test.cashier@onek.lk', password: 'TestPass@123' } })).cookie;

  console.log('\n4. Testing RBAC matrix across direct API calls...');
  // Customer denials
  assert((await req('/api/users', { cookie: custCookie })).status === 403, 'Customer blocked from /api/users');
  assert((await req('/api/suppliers', { cookie: custCookie })).status === 403, 'Customer blocked from /api/suppliers');
  assert((await req('/api/inventory', { cookie: custCookie })).status === 403, 'Customer blocked from /api/inventory');
  assert((await req('/api/reports', { cookie: custCookie })).status === 403, 'Customer blocked from /api/reports');
  assert((await req('/api/settings', { method: 'PUT', cookie: custCookie, body: { StoreName: 'HACK' } })).status === 403, 'Customer blocked from PUT /api/settings');

  // Cashier rules
  assert((await req('/api/products?limit=1', { cookie: cashCookie })).data.products[0].CostPrice === undefined, 'Cashier does NOT see CostPrice');
  assert((await req('/api/suppliers', { cookie: cashCookie })).status === 403, 'Cashier blocked from /api/suppliers');
  assert((await req('/api/users', { cookie: cashCookie })).status === 403, 'Cashier blocked from /api/users');
  assert((await req('/api/reports', { cookie: cashCookie })).data.profitEstimate === undefined, 'Cashier report hides profit estimates');

  // Supervisor rules
  assert((await req('/api/products?limit=1', { cookie: supCookie })).data.products[0].CostPrice === undefined, 'Supervisor does NOT see CostPrice');
  assert((await req('/api/suppliers', { cookie: supCookie })).status === 403, 'Supervisor blocked from /api/suppliers');
  const supReport = await req('/api/reports', { cookie: supCookie });
  assert(supReport.status === 200 && Array.isArray(supReport.data.cashierSummaries) && supReport.data.profitEstimate === undefined, 'Supervisor sees cashierSummaries but NOT profitEstimate');

  // Manager rules
  assert((await req('/api/products?limit=1', { cookie: mgrCookie })).data.products[0].CostPrice !== undefined, 'Manager DOES see CostPrice');
  assert((await req('/api/suppliers', { cookie: mgrCookie })).status === 200, 'Manager CAN access /api/suppliers');
  assert((await req('/api/users', { cookie: mgrCookie })).status === 403, 'Manager blocked from /api/users');
  assert((await req('/api/settings', { method: 'PUT', cookie: mgrCookie, body: { StoreName: 'X', Address: 'Y' } })).status === 403, 'Manager blocked from PUT /api/settings');
  assert((await req('/api/reports', { cookie: mgrCookie })).data.profitEstimate !== undefined, 'Manager DOES see profitEstimate');

  // No PasswordHash leaked anywhere
  const usersJson = JSON.stringify(usersList.data);
  assert(!usersJson.includes('PasswordHash'), 'PasswordHash never appears in /api/users response');

  console.log('\n5. Testing transactional business rules (pricing, oversell, POS discount, return, exchange, cancel)...');
  const prods = adminProds.data.products;
  const v1 = prods[0].variants[0];
  const v2 = prods[0].variants[1] || prods[1].variants[0];
  const startStockV1 = v1.StockQty;

  // Spoofed client price on Online order must be ignored
  const onlineOrd = await req('/api/orders', {
    method: 'POST',
    cookie: custCookie,
    body: {
      orderType: 'Online',
      paymentMethod: 'Card',
      deliveryAddress: '[TEST] 123 Lake Rd',
      deliveryCity: 'Kurunegala',
      deliveryPhone: '0771112222',
      notes: '[TEST] Automated verification order',
      items: [{ variantId: v1.VariantID, quantity: 2, unitPrice: 1, price: 1 }],
      totalAmount: 2,
    },
  });
  assert(onlineOrd.status === 201, `Online order created (#${onlineOrd.data?.order?.OrderID})`);
  createdRecords.orders.push({ id: onlineOrd.data.order.OrderID, type: 'Online', note: '[TEST] spoof-price check' });
  const expectedTotal = Number(prods[0].SellingPrice) * 2;
  assert(Number(onlineOrd.data.order.TotalAmount) === expectedTotal, `Server ignored spoofed price and computed ${expectedTotal} LKR`);

  // Verify stock deducted
  const afterOnline = await req(`/api/products/${prods[0].ProductID}`);
  const stockAfterOnline = afterOnline.data.product.variants.find((x) => x.VariantID === v1.VariantID).StockQty;
  assert(stockAfterOnline === startStockV1 - 2, `Online order reduced stock from ${startStockV1} to ${stockAfterOnline}`);

  // Oversell check must fail cleanly with 409
  const oversell = await req('/api/orders', {
    method: 'POST',
    cookie: custCookie,
    body: {
      orderType: 'Online',
      paymentMethod: 'Cash',
      deliveryAddress: '[TEST] Oversell attempt',
      deliveryPhone: '0771112222',
      items: [{ variantId: v1.VariantID, quantity: 9999 }],
    },
  });
  assert(oversell.status === 409, `Oversell rejected cleanly with 409 (got ${oversell.status})`);

  // Cashier excessive discount check must fail with 403
  const badDisc = await req('/api/orders', {
    method: 'POST',
    cookie: cashCookie,
    body: {
      orderType: 'In-Store',
      paymentMethod: 'Cash',
      discountType: 'percent',
      discountValue: 50,
      items: [{ variantId: v1.VariantID, quantity: 1 }],
    },
  });
  assert(badDisc.status === 403, `Cashier 50% discount rejected with 403 (got ${badDisc.status})`);

  // Valid POS sale by Cashier
  const posOrd = await req('/api/orders', {
    method: 'POST',
    cookie: cashCookie,
    body: {
      orderType: 'In-Store',
      paymentMethod: 'Cash',
      discountType: 'percent',
      discountValue: 5,
      cashTendered: 50000,
      notes: '[TEST] POS sale',
      items: [{ variantId: v1.VariantID, quantity: 1 }],
    },
  });
  assert(posOrd.status === 201, `POS sale created (#${posOrd.data?.order?.OrderID})`);
  createdRecords.orders.push({ id: posOrd.data.order.OrderID, type: 'In-Store', note: '[TEST] POS 5% disc' });

  // Return request exceeding bought qty fails
  const overRet = await req('/api/returns', {
    method: 'POST',
    cookie: custCookie,
    body: {
      orderId: onlineOrd.data.order.OrderID,
      variantId: v1.VariantID,
      quantity: 5,
      returnType: 'Return',
      reason: '[TEST] Exceeds bought qty',
    },
  });
  assert(overRet.status === 409, `Excess return qty blocked with 409 (got ${overRet.status})`);

  // Valid Return request by Customer (qty 1 of 2 bought)
  const retReq = await req('/api/returns', {
    method: 'POST',
    cookie: custCookie,
    body: {
      orderId: onlineOrd.data.order.OrderID,
      variantId: v1.VariantID,
      quantity: 1,
      returnType: 'Return',
      reason: '[TEST] Automated return check',
    },
  });
  assert(retReq.status === 201, `Return request created (#RET-${retReq.data?.returnRequest?.ReturnID})`);
  const returnId = retReq.data.returnRequest.ReturnID;
  createdRecords.returns.push({ id: returnId, type: 'Return', note: '[TEST] single-approve check' });

  // Cashier cannot approve returns
  const cashApprove = await req(`/api/returns/${returnId}`, {
    method: 'PATCH',
    cookie: cashCookie,
    body: { action: 'Approve' },
  });
  assert(cashApprove.status === 403, `Cashier blocked from approving return (got ${cashApprove.status})`);

  // Supervisor approves return -> restores stock by +1
  const stockBeforeApprove = (await req(`/api/products/${prods[0].ProductID}`)).data.product.variants.find((x) => x.VariantID === v1.VariantID).StockQty;
  const supApprove = await req(`/api/returns/${returnId}`, {
    method: 'PATCH',
    cookie: supCookie,
    body: { action: 'Approve' },
  });
  assert(supApprove.status === 200, 'Supervisor approved return');
  const stockAfterApprove = (await req(`/api/products/${prods[0].ProductID}`)).data.product.variants.find((x) => x.VariantID === v1.VariantID).StockQty;
  assert(stockAfterApprove === stockBeforeApprove + 1, `Approved return restored stock +1 (${stockBeforeApprove} -> ${stockAfterApprove})`);

  // Second approval MUST fail with 409 (approved only once!)
  const doubleApprove = await req(`/api/returns/${returnId}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { action: 'Approve' },
  });
  assert(doubleApprove.status === 409, `Double return approval blocked with 409 (got ${doubleApprove.status})`);

  // Cancel POS order -> restores stock once
  const stockBeforeCancel = (await req(`/api/products/${prods[0].ProductID}`)).data.product.variants.find((x) => x.VariantID === v1.VariantID).StockQty;
  const cancelRes = await req(`/api/orders/${posOrd.data.order.OrderID}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { orderStatus: 'Cancelled' },
  });
  assert(cancelRes.status === 200 && cancelRes.data.order.stockRestoredNow === true, 'Order cancellation restored stock');
  const stockAfterCancel = (await req(`/api/products/${prods[0].ProductID}`)).data.product.variants.find((x) => x.VariantID === v1.VariantID).StockQty;
  assert(stockAfterCancel === stockBeforeCancel + 1, `Stock restored once after cancel (${stockBeforeCancel} -> ${stockAfterCancel})`);

  // Re-cancelling must NOT double restore
  const recancel = await req(`/api/orders/${posOrd.data.order.OrderID}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { orderStatus: 'Cancelled' },
  });
  assert(recancel.data.order.stockRestoredNow === false, 'Repeat cancel did NOT double-restore stock');

  // Verify Exchange flow atomically on the remaining 1 item of online order
  const v2Before = (await req(`/api/products/${prods[0].ProductID}`)).data.product.variants.find((x) => x.VariantID === v2.VariantID)?.StockQty ?? null;
  if (v2Before !== null && v2.VariantID !== v1.VariantID && v2Before >= 1) {
    const v1Before = stockAfterCancel;
    const exReq = await req('/api/returns', {
      method: 'POST',
      cookie: custCookie,
      body: {
        orderId: onlineOrd.data.order.OrderID,
        variantId: v1.VariantID,
        quantity: 1,
        returnType: 'Exchange',
        replacementVariantId: v2.VariantID,
        reason: '[TEST] Exchange size swap',
      },
    });
    assert(exReq.status === 201, `Exchange request created (#RET-${exReq.data?.returnRequest?.ReturnID})`);
    createdRecords.returns.push({ id: exReq.data.returnRequest.ReturnID, type: 'Exchange', note: '[TEST] atomic swap' });

    const exApp = await req(`/api/returns/${exReq.data.returnRequest.ReturnID}`, {
      method: 'PATCH',
      cookie: supCookie,
      body: { action: 'Approve' },
    });
    assert(exApp.status === 200, 'Exchange approved atomically');

    const freshVars = (await req(`/api/products/${prods[0].ProductID}`)).data.product.variants;
    const v1After = freshVars.find((x) => x.VariantID === v1.VariantID).StockQty;
    const v2After = freshVars.find((x) => x.VariantID === v2.VariantID).StockQty;
    assert(v1After === v1Before + 1 && v2After === v2Before - 1, `Exchange swapped stock atomically (v1: ${v1Before}->${v1After}, v2: ${v2Before}->${v2After})`);
  }

  console.log('\n6. Verify orders appear in Admin Reports...');
  const rep = await req('/api/reports?period=daily', { cookie: adminCookie });
  assert(rep.status === 200 && rep.data.summary.totalOrders >= 1, `Daily Asia/Colombo report reflects test order(s) (revenue: ${rep.data.summary.totalRevenue})`);

  console.log('\n=== ALL API, RBAC, AND TRANSACTION TESTS PASSED! ===');
  console.log('Test records created in this run:');
  console.log(JSON.stringify(createdRecords, null, 2));
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err.message);
  process.exit(1);
});
