import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getPool, sql } from '@/lib/db';
import { PERMISSIONS, ROLES } from '@/lib/permissions';
import { getColomboDateString, getColomboDayBounds, getColomboPeriodBounds, roundMoney } from '@/lib/format';
import { jsonError } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET(request) {
  const { user, error } = await requireAuth(request, PERMISSIONS.VIEW_OWN_SALES_REPORT);
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get('period') || 'monthly';
    const customStart = searchParams.get('startDate') || null;
    const customEnd = searchParams.get('endDate') || null;
    const overviewOnly = searchParams.get('scope') === 'overview';

    const pool = await getPool();
    const role = user.RoleName;

    // Dashboard overview KPIs (always in Asia/Colombo time)
    const todayBounds = getColomboDayBounds(getColomboDateString());

    const overviewReq = pool
      .request()
      .input('TodayStart', sql.DateTime, todayBounds.startUtc)
      .input('TodayEnd', sql.DateTime, todayBounds.endUtc);

    if (role === ROLES.CASHIER) {
      overviewReq.input('CashierID', sql.Int, user.UserID);
    }

    const overviewSalesFilter =
      role === ROLES.CASHIER ? 'AND o.CashierID = @CashierID' : '';

    const overviewRes = await overviewReq.query(`
      SELECT
        ISNULL(SUM(CASE WHEN o.OrderDate >= @TodayStart AND o.OrderDate < @TodayEnd AND o.OrderStatus <> 'Cancelled' ${overviewSalesFilter} THEN o.TotalAmount ELSE 0 END), 0) AS TodaySales,
        SUM(CASE WHEN o.OrderDate >= @TodayStart AND o.OrderDate < @TodayEnd AND o.OrderStatus <> 'Cancelled' ${overviewSalesFilter} THEN 1 ELSE 0 END) AS TodayOrders,
        SUM(CASE WHEN o.OrderType = 'Online' AND o.OrderStatus IN ('Pending', 'Processing') THEN 1 ELSE 0 END) AS OpenOnlineOrders
      FROM dbo.Orders o;

      SELECT
        SUM(CASE WHEN pv.StockQty = 0 THEN 1 ELSE 0 END) AS OutOfStockCount,
        SUM(CASE WHEN pv.StockQty > 0 AND pv.StockQty <= pv.LowStockThreshold THEN 1 ELSE 0 END) AS LowStockCount,
        ISNULL(SUM(pv.StockQty), 0) AS TotalStockUnits
      FROM dbo.ProductVariants pv
      INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
      WHERE p.IsActive = 1;

      SELECT COUNT(*) AS PendingReturns
      FROM dbo.ReturnsExchanges
      WHERE Status = 'Pending';
    `);

    const overview = {
      todayDate: todayBounds.dateStr,
      timeZone: 'Asia/Colombo',
      todaySales: roundMoney(overviewRes.recordsets[0][0]?.TodaySales || 0),
      todayOrders: Number(overviewRes.recordsets[0][0]?.TodayOrders || 0),
      openOnlineOrders: Number(overviewRes.recordsets[0][0]?.OpenOnlineOrders || 0),
      outOfStockCount: Number(overviewRes.recordsets[1][0]?.OutOfStockCount || 0),
      lowStockCount: Number(overviewRes.recordsets[1][0]?.LowStockCount || 0),
      totalStockUnits: Number(overviewRes.recordsets[1][0]?.TotalStockUnits || 0),
      pendingReturns: Number(overviewRes.recordsets[2][0]?.PendingReturns || 0),
    };

    if (overviewOnly) {
      // Recent alerts & recent orders for dashboard home
      const extraRes = await pool.request().query(`
        SELECT TOP 6
          pv.VariantID, p.ProductName, pv.Size, pv.Color, pv.SKU, pv.StockQty, pv.LowStockThreshold
        FROM dbo.ProductVariants pv
        INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
        WHERE p.IsActive = 1 AND pv.StockQty <= pv.LowStockThreshold
        ORDER BY pv.StockQty ASC, p.ProductName;

        SELECT TOP 6
          o.OrderID, o.OrderDate, o.OrderType, o.TotalAmount, o.PaymentMethod, o.OrderStatus,
          cu.FullName AS CustomerName, ca.FullName AS CashierName
        FROM dbo.Orders o
        LEFT JOIN dbo.Users cu ON o.CustomerID = cu.UserID
        LEFT JOIN dbo.Users ca ON o.CashierID = ca.UserID
        ${role === ROLES.CASHIER ? `WHERE o.CashierID = ${Number(user.UserID)}` : ''}
        ORDER BY o.OrderDate DESC, o.OrderID DESC;
      `);

      return NextResponse.json({
        overview,
        lowStockAlerts: extraRes.recordsets[0],
        recentOrders: extraRes.recordsets[1],
      });
    }

    // Full reports scoped strictly by role
    const bounds = getColomboPeriodBounds(
      role === ROLES.CASHIER ? 'daily' : period,
      role === ROLES.CASHIER ? null : customStart,
      role === ROLES.CASHIER ? null : customEnd
    );

    const canSeeProfitAndStock = role === ROLES.ADMIN || role === ROLES.MANAGER;
    const canSeeCashierSummary =
      role === ROLES.ADMIN || role === ROLES.MANAGER || role === ROLES.SUPERVISOR;

    // 1. Sales summary & daily trend in Asia/Colombo
    const salesReq = pool
      .request()
      .input('StartUtc', sql.DateTime, bounds.startUtc)
      .input('EndUtc', sql.DateTime, bounds.endUtc);

    let cashierScopeSql = '';
    if (role === ROLES.CASHIER) {
      salesReq.input('CashierID', sql.Int, user.UserID);
      cashierScopeSql = 'AND o.CashierID = @CashierID';
    }

    const salesRes = await salesReq.query(`
      SELECT
        o.OrderID,
        o.OrderDate,
        o.OrderType,
        o.PaymentMethod,
        o.SubTotal,
        o.Discount,
        o.TotalAmount,
        o.OrderStatus,
        ca.FullName AS CashierName,
        o.CashierID
      FROM dbo.Orders o
      LEFT JOIN dbo.Users ca ON o.CashierID = ca.UserID
      WHERE o.OrderDate >= @StartUtc AND o.OrderDate < @EndUtc
        AND o.OrderStatus <> 'Cancelled'
        ${cashierScopeSql}
      ORDER BY o.OrderDate ASC
    `);

    const orders = salesRes.recordset;
    const totalRevenue = roundMoney(orders.reduce((s, o) => s + Number(o.TotalAmount || 0), 0));
    const totalDiscount = roundMoney(orders.reduce((s, o) => s + Number(o.Discount || 0), 0));
    const onlineRevenue = roundMoney(
      orders.filter((o) => o.OrderType === 'Online').reduce((s, o) => s + Number(o.TotalAmount || 0), 0)
    );
    const inStoreRevenue = roundMoney(
      orders.filter((o) => o.OrderType === 'In-Store').reduce((s, o) => s + Number(o.TotalAmount || 0), 0)
    );
    const cashRevenue = roundMoney(
      orders.filter((o) => o.PaymentMethod === 'Cash').reduce((s, o) => s + Number(o.TotalAmount || 0), 0)
    );
    const cardRevenue = roundMoney(
      orders.filter((o) => o.PaymentMethod === 'Card').reduce((s, o) => s + Number(o.TotalAmount || 0), 0)
    );

    // Group daily trend using Asia/Colombo date
    const dailyMap = new Map();
    for (const o of orders) {
      const dateKey = getColomboDateString(o.OrderDate);
      const curr = dailyMap.get(dateKey) || { date: dateKey, revenue: 0, orders: 0, online: 0, inStore: 0 };
      const amt = Number(o.TotalAmount || 0);
      curr.revenue = roundMoney(curr.revenue + amt);
      curr.orders += 1;
      if (o.OrderType === 'Online') curr.online = roundMoney(curr.online + amt);
      else curr.inStore = roundMoney(curr.inStore + amt);
      dailyMap.set(dateKey, curr);
    }
    const salesTrend = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    const payload = {
      role,
      period,
      periodLabel: bounds.label,
      timeZone: 'Asia/Colombo',
      overview,
      summary: {
        totalRevenue,
        totalOrders: orders.length,
        avgOrderValue: orders.length ? roundMoney(totalRevenue / orders.length) : 0,
        totalDiscount,
        onlineRevenue,
        inStoreRevenue,
        cashRevenue,
        cardRevenue,
      },
      salesTrend,
    };

    // 2. Cashier summaries (Supervisor, Manager, Admin)
    if (canSeeCashierSummary) {
      const cashierMap = new Map();
      for (const o of orders) {
        if (!o.CashierID) continue;
        const curr = cashierMap.get(o.CashierID) || {
          cashierId: o.CashierID,
          cashierName: o.CashierName || `Staff #${o.CashierID}`,
          orderCount: 0,
          totalSales: 0,
          totalDiscounts: 0,
          cashSales: 0,
          cardSales: 0,
        };
        curr.orderCount += 1;
        curr.totalSales = roundMoney(curr.totalSales + Number(o.TotalAmount || 0));
        curr.totalDiscounts = roundMoney(curr.totalDiscounts + Number(o.Discount || 0));
        if (o.PaymentMethod === 'Cash') curr.cashSales = roundMoney(curr.cashSales + Number(o.TotalAmount || 0));
        else curr.cardSales = roundMoney(curr.cardSales + Number(o.TotalAmount || 0));
        cashierMap.set(o.CashierID, curr);
      }
      payload.cashierSummaries = Array.from(cashierMap.values()).sort((a, b) => b.totalSales - a.totalSales);
    }

    // 3. Manager & Admin: Best sellers, Stock levels, Profit & Purchases estimates (current CostPrice!)
    if (canSeeProfitAndStock) {
      const detailRes = await pool
        .request()
        .input('StartUtc', sql.DateTime, bounds.startUtc)
        .input('EndUtc', sql.DateTime, bounds.endUtc)
        .query(`
          -- Sold items with current CostPrice for estimated profit
          SELECT
            p.ProductID,
            p.ProductName,
            c.CategoryName,
            SUM(oi.Quantity) AS UnitsSold,
            SUM(oi.Quantity * oi.UnitPrice) AS GrossRevenue,
            SUM(oi.Quantity * p.CostPrice) AS EstimatedCost
          FROM dbo.OrderItems oi
          INNER JOIN dbo.Orders o ON oi.OrderID = o.OrderID
          INNER JOIN dbo.ProductVariants pv ON oi.VariantID = pv.VariantID
          INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
          INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
          WHERE o.OrderDate >= @StartUtc AND o.OrderDate < @EndUtc
            AND o.OrderStatus <> 'Cancelled'
          GROUP BY p.ProductID, p.ProductName, c.CategoryName
          ORDER BY UnitsSold DESC, GrossRevenue DESC;

          -- Stock-In purchases estimate from InventoryLogs using current CostPrice
          SELECT
            p.ProductID,
            p.ProductName,
            pv.SKU,
            l.QuantityChanged AS UnitsIn,
            p.CostPrice AS CurrentCostPrice,
            (l.QuantityChanged * p.CostPrice) AS EstimatedPurchaseCost,
            l.Reason,
            l.LogDate,
            u.FullName AS UpdatedByName
          FROM dbo.InventoryLogs l
          INNER JOIN dbo.ProductVariants pv ON l.VariantID = pv.VariantID
          INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
          LEFT JOIN dbo.Users u ON l.UpdatedBy = u.UserID
          WHERE l.ChangeType = 'Stock-In'
            AND l.QuantityChanged > 0
            AND l.LogDate >= @StartUtc AND l.LogDate < @EndUtc
          ORDER BY l.LogDate DESC;

          -- Current stock levels & valuation
          SELECT
            c.CategoryName,
            SUM(pv.StockQty) AS UnitsInStock,
            SUM(pv.StockQty * p.CostPrice) AS EstimatedStockCost,
            SUM(pv.StockQty * p.SellingPrice) AS StockRetailValue
          FROM dbo.ProductVariants pv
          INNER JOIN dbo.Products p ON pv.ProductID = p.ProductID
          INNER JOIN dbo.Categories c ON p.CategoryID = c.CategoryID
          WHERE p.IsActive = 1
          GROUP BY c.CategoryName
          ORDER BY StockRetailValue DESC;
        `);

      const bestSellers = detailRes.recordsets[0].map((r) => {
        const rev = roundMoney(r.GrossRevenue || 0);
        const estCost = roundMoney(r.EstimatedCost || 0);
        return {
          ProductID: r.ProductID,
          ProductName: r.ProductName,
          CategoryName: r.CategoryName,
          UnitsSold: Number(r.UnitsSold || 0),
          GrossRevenue: rev,
          EstimatedCost: estCost,
          EstimatedProfit: roundMoney(rev - estCost),
        };
      });

      const estimatedCogs = roundMoney(bestSellers.reduce((s, b) => s + b.EstimatedCost, 0));
      const estimatedGrossProfit = roundMoney(totalRevenue - estimatedCogs);
      const purchases = detailRes.recordsets[1].map((p) => ({
        ...p,
        UnitsIn: Number(p.UnitsIn || 0),
        CurrentCostPrice: roundMoney(p.CurrentCostPrice || 0),
        EstimatedPurchaseCost: roundMoney(p.EstimatedPurchaseCost || 0),
      }));
      const estimatedPurchasesTotal = roundMoney(
        purchases.reduce((s, p) => s + p.EstimatedPurchaseCost, 0)
      );

      payload.profitEstimate = {
        revenue: totalRevenue,
        estimatedCogs,
        estimatedGrossProfit,
        estimatedMarginPct: totalRevenue > 0 ? roundMoney((estimatedGrossProfit / totalRevenue) * 100) : 0,
        note: 'Estimated using current product CostPrice (historical cost is not stored).',
      };
      payload.bestSellers = bestSellers;
      payload.purchases = {
        totalEstimatedCost: estimatedPurchasesTotal,
        totalUnitsIn: purchases.reduce((s, p) => s + p.UnitsIn, 0),
        entries: purchases,
        note: 'Estimated from Stock-In logs using current CostPrice.',
      };
      payload.stockByCategory = detailRes.recordsets[2].map((r) => ({
        CategoryName: r.CategoryName,
        UnitsInStock: Number(r.UnitsInStock || 0),
        EstimatedStockCost: roundMoney(r.EstimatedStockCost || 0),
        StockRetailValue: roundMoney(r.StockRetailValue || 0),
      }));
    }

    // 4. Cashier's own list of orders for the day
    if (role === ROLES.CASHIER) {
      payload.ownOrders = orders;
    }

    return NextResponse.json(payload);
  } catch (err) {
    console.error('Reports GET error:', err.message);
    return jsonError('Failed to generate reports.', 500);
  }
}
