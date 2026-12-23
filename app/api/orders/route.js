import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import {
  getMaxDiscountPercent,
  isStaffRole,
  PERMISSIONS,
  ROLES,
} from '@/lib/permissions';
import { getShopSettings } from '@/lib/settings';
import { roundMoney } from '@/lib/format';
import {
  createHttpError,
  jsonError,
  mapSqlError,
  parsePositiveInt,
} from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  const { user, error } = await requireAuth(request);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const orderType = searchParams.get('orderType') || '';
    const status = searchParams.get('status') || '';
    const search = (searchParams.get('search') || '').trim();
    const customerFilterId = parsePositiveInt(searchParams.get('customerId'));
    const limit = Math.min(200, Math.max(1, parsePositiveInt(searchParams.get('limit')) || 50));

    const pool = await getPool();
    const req = pool.request();
    const where = [];

    if (!isStaffRole(user.RoleName)) {
      req.input('OwnerID', sql.Int, user.UserID);
      where.push('o.CustomerID = @OwnerID');
    } else if (customerFilterId) {
      req.input('FilterCustomerID', sql.Int, customerFilterId);
      where.push('o.CustomerID = @FilterCustomerID');
    }

    if (orderType === 'Online' || orderType === 'In-Store') {
      req.input('OrderType', sql.NVarChar(20), orderType);
      where.push('o.OrderType = @OrderType');
    }
    if (['Pending', 'Processing', 'Completed', 'Cancelled'].includes(status)) {
      req.input('OrderStatus', sql.NVarChar(30), status);
      where.push('o.OrderStatus = @OrderStatus');
    }
    if (search) {
      const numeric = parsePositiveInt(search.replace(/^OK-/i, ''));
      req.input('Search', sql.NVarChar(120), `%${search}%`);
      if (numeric) {
        req.input('OrderNum', sql.Int, numeric);
        where.push('(o.OrderID = @OrderNum OR cu.FullName LIKE @Search OR cu.Email LIKE @Search OR ca.FullName LIKE @Search)');
      } else {
        where.push('(cu.FullName LIKE @Search OR cu.Email LIKE @Search OR ca.FullName LIKE @Search OR om.DeliveryPhone LIKE @Search)');
      }
    }

    req.input('Limit', sql.Int, limit);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const res = await req.query(`
      SELECT TOP (@Limit)
        o.OrderID,
        o.CustomerID,
        cu.FullName AS CustomerName,
        cu.Email AS CustomerEmail,
        o.CashierID,
        ca.FullName AS CashierName,
        o.OrderDate,
        o.OrderType,
        o.SubTotal,
        o.Discount,
        o.TotalAmount,
        o.PaymentMethod,
        o.OrderStatus,
        om.DeliveryAddress,
        om.DeliveryCity,
        om.DeliveryPhone,
        om.Notes,
        om.CashTendered,
        om.StockRestoredAt,
        (SELECT SUM(oi.Quantity) FROM dbo.OrderItems oi WHERE oi.OrderID = o.OrderID) AS ItemCount
      FROM dbo.Orders o
      LEFT JOIN dbo.Users cu ON o.CustomerID = cu.UserID
      LEFT JOIN dbo.Users ca ON o.CashierID = ca.UserID
      LEFT JOIN dbo.OrderMeta om ON o.OrderID = om.OrderID
      ${whereSql}
      ORDER BY o.OrderDate DESC, o.OrderID DESC
    `);

    const orders = res.recordset;

    if (orders.length > 0) {
      const ids = orders.map((o) => Number(o.OrderID));
      const iReq = pool.request();
      const params = ids.map((id, idx) => {
        iReq.input(`oid${idx}`, sql.Int, id);
        return `@oid${idx}`;
      });
      const itemsRes = await iReq.query(`
        SELECT
          oi.OrderItemID,
          oi.OrderID,
          oi.VariantID,
          oi.Quantity,
          oi.UnitPrice,
          pv.Size,
          pv.Color,
          pv.SKU,
          p.ProductID,
          p.ProductName,
          p.ImageUrl,
          c.CategoryName
        FROM dbo.OrderItems oi
        INNER JOIN dbo.ProductVariants pv ON oi.VariantID = pv.VariantID
        INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
        INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
        WHERE oi.OrderID IN (${params.join(',')})
        ORDER BY oi.OrderItemID
      `);
      const byOrder = new Map();
      for (const item of itemsRes.recordset) {
        if (!byOrder.has(item.OrderID)) byOrder.set(item.OrderID, []);
        byOrder.get(item.OrderID).push(item);
      }
      for (const o of orders) {
        o.items = byOrder.get(o.OrderID) || [];
      }
    }

    return NextResponse.json({ orders });
  } catch (err) {
    console.error('Orders GET error:', err.message);
    return jsonError('Failed to load orders.', 500);
  }
}

export async function POST(request) {
  const { user, error } = await requireAuth(request);
  if (error) return error;

  try {
    const body = await request.json().catch(() => ({}));
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const requestedOrderType = body.orderType === 'In-Store' ? 'In-Store' : 'Online';
    const paymentMethod = body.paymentMethod === 'Card' ? 'Card' : 'Cash';

    if (rawItems.length === 0) {
      return jsonError('Order must contain at least one item.', 400);
    }

    // Only staff can create In-Store POS orders
    if (requestedOrderType === 'In-Store' && !isStaffRole(user.RoleName)) {
      return jsonError('Only staff members can create POS in-store sales.', 403);
    }

    // Aggregate duplicate variant lines
    const qtyByVariant = new Map();
    for (const line of rawItems) {
      const variantId = parsePositiveInt(line.variantId);
      const quantity = parsePositiveInt(line.quantity);
      if (!variantId || !quantity) {
        return jsonError('Each item must have a valid variantId and positive quantity.', 400);
      }
      qtyByVariant.set(variantId, (qtyByVariant.get(variantId) || 0) + quantity);
    }

    // Optional delivery / metadata fields (NEVER accept or store card number/CVV/expiry)
    const deliveryAddress = String(body.deliveryAddress || '').trim().slice(0, 300);
    const deliveryCity = String(body.deliveryCity || '').trim().slice(0, 100);
    const deliveryPhone = String(body.deliveryPhone || '').trim().slice(0, 30);
    const notes = String(body.notes || '').trim().slice(0, 300);
    const cashTenderedInput =
      body.cashTendered !== undefined && body.cashTendered !== null && body.cashTendered !== ''
        ? Number(body.cashTendered)
        : null;

    if (requestedOrderType === 'Online' && !deliveryAddress) {
      return jsonError('Delivery address is required for online orders.', 400);
    }
    if (requestedOrderType === 'Online' && !deliveryPhone) {
      return jsonError('Contact phone number is required for online orders.', 400);
    }

    const settings = await getShopSettings();
    const discountType = body.discountType === 'percent' ? 'percent' : 'amount';
    const rawDiscountVal = Number(body.discountValue || 0);

    const createdOrder = await withTransaction(async (tx) => {
      // Load authoritative variant & product prices from DB (ignore client prices!)
      const lineItems = [];
      let subTotal = 0;

      for (const [variantId, qty] of qtyByVariant.entries()) {
        const vRes = await new sql.Request(tx)
          .input('VariantID', sql.Int, variantId)
          .query(`
            SELECT
              pv.VariantID,
              pv.ProductID,
              pv.Size,
              pv.Color,
              pv.SKU,
              pv.StockQty,
              p.ProductName,
              p.SellingPrice,
              p.IsActive
            FROM dbo.ProductVariants pv
            INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
            WHERE pv.VariantID = @VariantID
          `);

        const row = vRes.recordset[0];
        if (!row) {
          throw createHttpError(`Selected item (variant #${variantId}) does not exist.`, 404);
        }
        if (!row.IsActive) {
          throw createHttpError(`"${row.ProductName}" is no longer available.`, 400);
        }
        if (row.StockQty < qty) {
          throw createHttpError(
            `Insufficient stock for "${row.ProductName}" (${[row.Size, row.Color].filter(Boolean).join('/')}). Available: ${row.StockQty}, requested: ${qty}.`,
            409
          );
        }

        const unitPrice = roundMoney(row.SellingPrice);
        subTotal = roundMoney(subTotal + unitPrice * qty);
        lineItems.push({ ...row, Quantity: qty, UnitPrice: unitPrice });
      }

      // Compute & validate discount server-side
      let discountAmount = 0;
      if (requestedOrderType === 'In-Store' && rawDiscountVal > 0) {
        if (!Number.isFinite(rawDiscountVal) || rawDiscountVal < 0) {
          throw createHttpError('Invalid discount value.', 400);
        }
        discountAmount =
          discountType === 'percent'
            ? roundMoney((subTotal * rawDiscountVal) / 100)
            : roundMoney(rawDiscountVal);

        if (discountAmount > subTotal) {
          throw createHttpError('Discount cannot exceed the subtotal.', 400);
        }

        const maxPct = getMaxDiscountPercent(user.RoleName, settings);
        const effectivePct = subTotal > 0 ? (discountAmount / subTotal) * 100 : 0;
        if (effectivePct > maxPct + 0.001) {
          throw createHttpError(
            `Your role (${user.RoleName}) allows discounts up to ${maxPct}% (maximum ${roundMoney(
              (subTotal * maxPct) / 100
            ).toFixed(2)} LKR on this bill).`,
            403
          );
        }
      }

      const totalAmount = roundMoney(Math.max(0, subTotal - discountAmount));

      let cashTendered = null;
      if (requestedOrderType === 'In-Store' && paymentMethod === 'Cash') {
        if (cashTenderedInput !== null && Number.isFinite(cashTenderedInput)) {
          if (cashTenderedInput + 0.001 < totalAmount) {
            throw createHttpError('Cash tendered must be at least the total amount due.', 400);
          }
          cashTendered = roundMoney(cashTenderedInput);
        }
      }

      // Determine CustomerID & CashierID
      const customerId =
        requestedOrderType === 'Online'
          ? user.UserID
          : parsePositiveInt(body.customerId) || null;
      const cashierId = requestedOrderType === 'In-Store' ? user.UserID : null;
      const orderStatus = requestedOrderType === 'In-Store' ? 'Completed' : 'Pending';

      // Insert Order
      const oRes = await new sql.Request(tx)
        .input('CustomerID', sql.Int, customerId)
        .input('CashierID', sql.Int, cashierId)
        .input('OrderType', sql.NVarChar(20), requestedOrderType)
        .input('SubTotal', sql.Decimal(10, 2), subTotal)
        .input('Discount', sql.Decimal(10, 2), discountAmount)
        .input('TotalAmount', sql.Decimal(10, 2), totalAmount)
        .input('PaymentMethod', sql.NVarChar(20), paymentMethod)
        .input('OrderStatus', sql.NVarChar(30), orderStatus)
        .query(`
          INSERT INTO dbo.Orders (CustomerID, CashierID, OrderType, SubTotal, Discount, TotalAmount, PaymentMethod, OrderStatus)
          OUTPUT INSERTED.*
          VALUES (@CustomerID, @CashierID, @OrderType, @SubTotal, @Discount, @TotalAmount, @PaymentMethod, @OrderStatus)
        `);
      const order = oRes.recordset[0];

      // Insert OrderMeta
      await new sql.Request(tx)
        .input('OrderID', sql.Int, order.OrderID)
        .input('DeliveryAddress', sql.NVarChar(300), deliveryAddress || null)
        .input('DeliveryCity', sql.NVarChar(100), deliveryCity || null)
        .input('DeliveryPhone', sql.NVarChar(30), deliveryPhone || null)
        .input('Notes', sql.NVarChar(300), notes || null)
        .input('CashTendered', sql.Decimal(10, 2), cashTendered)
        .query(`
          INSERT INTO dbo.OrderMeta (OrderID, DeliveryAddress, DeliveryCity, DeliveryPhone, Notes, CashTendered)
          VALUES (@OrderID, @DeliveryAddress, @DeliveryCity, @DeliveryPhone, @Notes, @CashTendered)
        `);

      // Atomic conditional stock deduction + OrderItems + InventoryLogs
      const savedItems = [];
      for (const item of lineItems) {
        const deduct = await new sql.Request(tx)
          .input('VariantID', sql.Int, item.VariantID)
          .input('Qty', sql.Int, item.Quantity)
          .query(`
            UPDATE dbo.ProductVariants
            SET StockQty = StockQty - @Qty
            OUTPUT INSERTED.StockQty
            WHERE VariantID = @VariantID AND StockQty >= @Qty
          `);

        if (!deduct.recordset[0]) {
          throw createHttpError(
            `Stock changed while processing "${item.ProductName}". Please refresh and try again.`,
            409
          );
        }

        const oiRes = await new sql.Request(tx)
          .input('OrderID', sql.Int, order.OrderID)
          .input('VariantID', sql.Int, item.VariantID)
          .input('Quantity', sql.Int, item.Quantity)
          .input('UnitPrice', sql.Decimal(10, 2), item.UnitPrice)
          .query(`
            INSERT INTO dbo.OrderItems (OrderID, VariantID, Quantity, UnitPrice)
            OUTPUT INSERTED.OrderItemID
            VALUES (@OrderID, @VariantID, @Quantity, @UnitPrice)
          `);

        await new sql.Request(tx)
          .input('VariantID', sql.Int, item.VariantID)
          .input('ChangeType', sql.NVarChar(30), 'Sale')
          .input('QuantityChanged', sql.Int, -item.Quantity)
          .input(
            'Reason',
            sql.NVarChar(255),
            `${requestedOrderType} Order #OK-${String(order.OrderID).padStart(5, '0')}`
          )
          .input('UpdatedBy', sql.Int, user.UserID)
          .query(`
            INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
            VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
          `);

        savedItems.push({
          OrderItemID: oiRes.recordset[0].OrderItemID,
          OrderID: order.OrderID,
          VariantID: item.VariantID,
          ProductID: item.ProductID,
          ProductName: item.ProductName,
          Size: item.Size,
          Color: item.Color,
          SKU: item.SKU,
          Quantity: item.Quantity,
          UnitPrice: item.UnitPrice,
        });
      }

      let customerName = requestedOrderType === 'Online' ? user.FullName : null;
      if (requestedOrderType === 'In-Store' && customerId) {
        const cRes = await new sql.Request(tx)
          .input('CustomerID', sql.Int, customerId)
          .query('SELECT FullName FROM dbo.Users WHERE UserID = @CustomerID');
        customerName = cRes.recordset[0]?.FullName || null;
      }

      return {
        ...order,
        CustomerName: customerName,
        CashierName: requestedOrderType === 'In-Store' ? user.FullName : null,
        DeliveryAddress: deliveryAddress || null,
        DeliveryCity: deliveryCity || null,
        DeliveryPhone: deliveryPhone || null,
        Notes: notes || null,
        CashTendered: cashTendered,
        ChangeAmount:
          cashTendered !== null ? roundMoney(Math.max(0, cashTendered - totalAmount)) : null,
        items: savedItems,
      };
    });

    return NextResponse.json({ order: createdOrder }, { status: 201 });
  } catch (err) {
    console.error('Orders POST error:', err.message);
    const mapped = mapSqlError(err, 'Unable to place order. Please try again.');
    return jsonError(mapped.message, mapped.status);
  }
}
