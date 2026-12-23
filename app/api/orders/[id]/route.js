import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql, withTransaction } from '@/lib/db';
import { isStaffRole, PERMISSIONS } from '@/lib/permissions';
import { createHttpError, jsonError, mapSqlError, parsePositiveInt } from '@/lib/http';

export const runtime = 'nodejs';

const VALID_STATUSES = ['Pending', 'Processing', 'Completed', 'Cancelled'];

export async function GET(request, { params }) {
  const { user, error } = await requireAuth(request);
  if (error) return error;

  const { id } = await params;
  const orderId = parsePositiveInt(id);
  if (!orderId) return jsonError('Invalid order ID.', 400);

  try {
    const pool = await getPool();
    const res = await pool
      .request()
      .input('OrderID', sql.Int, orderId)
      .query(`
        SELECT
          o.*,
          cu.FullName AS CustomerName,
          cu.Email AS CustomerEmail,
          ca.FullName AS CashierName,
          om.DeliveryAddress,
          om.DeliveryCity,
          om.DeliveryPhone,
          om.Notes,
          om.CashTendered,
          om.StockRestoredAt
        FROM dbo.Orders o
        LEFT JOIN dbo.Users cu ON o.CustomerID = cu.UserID
        LEFT JOIN dbo.Users ca ON o.CashierID = ca.UserID
        LEFT JOIN dbo.OrderMeta om ON o.OrderID = om.OrderID
        WHERE o.OrderID = @OrderID
      `);

    const order = res.recordset[0];
    if (!order) return jsonError('Order not found.', 404);

    if (!isStaffRole(user.RoleName) && order.CustomerID !== user.UserID) {
      return jsonError('You do not have permission to view this order.', 403);
    }

    const itemsRes = await pool
      .request()
      .input('OrderID', sql.Int, orderId)
      .query(`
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
          p.ImageUrl
        FROM dbo.OrderItems oi
        INNER JOIN dbo.ProductVariants pv ON oi.VariantID = pv.VariantID
        INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
        WHERE oi.OrderID = @OrderID
        ORDER BY oi.OrderItemID
      `);

    return NextResponse.json({
      order: { ...order, items: itemsRes.recordset },
    });
  } catch (err) {
    console.error('Order GET error:', err.message);
    return jsonError('Failed to load order.', 500);
  }
}

export async function PATCH(request, { params }) {
  const { user, error } = await requireAuth(request, PERMISSIONS.MANAGE_ONLINE_ORDERS);
  if (error) return error;

  const { id } = await params;
  const orderId = parsePositiveInt(id);
  if (!orderId) return jsonError('Invalid order ID.', 400);

  try {
    const body = await request.json().catch(() => ({}));
    const newStatus = String(body.orderStatus || '').trim();
    if (!VALID_STATUSES.includes(newStatus)) {
      return jsonError(
        `Invalid order status. Allowed values: ${VALID_STATUSES.join(', ')}.`,
        400
      );
    }

    const updated = await withTransaction(async (tx) => {
      const existingRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .query(`
          SELECT o.OrderID, o.OrderStatus, o.OrderType, om.StockRestoredAt
          FROM dbo.Orders o WITH (UPDLOCK, ROWLOCK)
          LEFT JOIN dbo.OrderMeta om WITH (UPDLOCK, ROWLOCK) ON o.OrderID = om.OrderID
          WHERE o.OrderID = @OrderID
        `);

      const current = existingRes.recordset[0];
      if (!current) throw createHttpError('Order not found.', 404);

      if (current.OrderStatus === 'Cancelled' && newStatus !== 'Cancelled') {
        throw createHttpError(
          'A cancelled order cannot be reopened because stock has already been restored.',
          409
        );
      }

      // Restore stock ONCE when transitioning to Cancelled
      if (newStatus === 'Cancelled' && !current.StockRestoredAt) {
        const itemsRes = await new sql.Request(tx)
          .input('OrderID', sql.Int, orderId)
          .query('SELECT VariantID, Quantity FROM dbo.OrderItems WHERE OrderID = @OrderID');

        for (const item of itemsRes.recordset) {
          await new sql.Request(tx)
            .input('VariantID', sql.Int, item.VariantID)
            .input('Qty', sql.Int, item.Quantity)
            .query(`
              UPDATE dbo.ProductVariants
              SET StockQty = StockQty + @Qty
              WHERE VariantID = @VariantID
            `);

          await new sql.Request(tx)
            .input('VariantID', sql.Int, item.VariantID)
            .input('ChangeType', sql.NVarChar(30), 'Return')
            .input('QuantityChanged', sql.Int, item.Quantity)
            .input(
              'Reason',
              sql.NVarChar(255),
              `Order #OK-${String(orderId).padStart(5, '0')} cancelled — stock restored`
            )
            .input('UpdatedBy', sql.Int, user.UserID)
            .query(`
              INSERT INTO dbo.InventoryLogs (VariantID, ChangeType, QuantityChanged, Reason, UpdatedBy)
              VALUES (@VariantID, @ChangeType, @QuantityChanged, @Reason, @UpdatedBy)
            `);
        }

        const metaExists = await new sql.Request(tx)
          .input('OrderID', sql.Int, orderId)
          .query('SELECT OrderID FROM dbo.OrderMeta WHERE OrderID = @OrderID');

        if (metaExists.recordset.length > 0) {
          await new sql.Request(tx)
            .input('OrderID', sql.Int, orderId)
            .query('UPDATE dbo.OrderMeta SET StockRestoredAt = GETDATE(), UpdatedAt = GETDATE() WHERE OrderID = @OrderID');
        } else {
          await new sql.Request(tx)
            .input('OrderID', sql.Int, orderId)
            .query('INSERT INTO dbo.OrderMeta (OrderID, StockRestoredAt) VALUES (@OrderID, GETDATE())');
        }
      }

      const updRes = await new sql.Request(tx)
        .input('OrderID', sql.Int, orderId)
        .input('OrderStatus', sql.NVarChar(30), newStatus)
        .query(`
          UPDATE dbo.Orders
          SET OrderStatus = @OrderStatus
          OUTPUT INSERTED.*
          WHERE OrderID = @OrderID
        `);

      return {
        ...updRes.recordset[0],
        stockRestoredNow: newStatus === 'Cancelled' && !current.StockRestoredAt,
      };
    });

    return NextResponse.json({ order: updated });
  } catch (err) {
    console.error('Order PATCH error:', err.message);
    const mapped = mapSqlError(err, 'Failed to update order status.');
    return jsonError(mapped.message, mapped.status);
  }
}
