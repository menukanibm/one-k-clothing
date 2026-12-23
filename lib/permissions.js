export const ROLES = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  SUPERVISOR: 'Supervisor',
  CASHIER: 'Cashier',
  CUSTOMER: 'Customer',
};

export const STAFF_ROLES = [
  ROLES.ADMIN,
  ROLES.MANAGER,
  ROLES.SUPERVISOR,
  ROLES.CASHIER,
];

export const PERMISSIONS = {
  MANAGE_USERS: [ROLES.ADMIN],
  MANAGE_SETTINGS: [ROLES.ADMIN],
  VIEW_PRODUCTS_STAFF: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.CASHIER],
  MANAGE_PRODUCTS: [ROLES.ADMIN, ROLES.MANAGER],
  VIEW_COST_PRICE: [ROLES.ADMIN, ROLES.MANAGER],
  VIEW_INVENTORY: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.CASHIER],
  MANAGE_INVENTORY: [ROLES.ADMIN, ROLES.MANAGER],
  MANAGE_SUPPLIERS: [ROLES.ADMIN, ROLES.MANAGER],
  USE_POS: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.CASHIER],
  MANAGE_ONLINE_ORDERS: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.CASHIER],
  REQUEST_RETURN: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.CASHIER, ROLES.CUSTOMER],
  APPROVE_RETURN: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR],
  VIEW_ALL_REPORTS: [ROLES.ADMIN],
  VIEW_MANAGER_REPORTS: [ROLES.ADMIN, ROLES.MANAGER],
  VIEW_SUPERVISOR_REPORTS: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR],
  VIEW_OWN_SALES_REPORT: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.CASHIER],
  VIEW_CUSTOMERS: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.CASHIER],
};

export function hasPermission(roleName, permissionKey) {
  if (!roleName) return false;
  const allowed = PERMISSIONS[permissionKey];
  if (!allowed) return false;
  return allowed.includes(roleName);
}

export function isStaffRole(roleName) {
  const normalized = String(roleName || '').trim().toLowerCase();
  return STAFF_ROLES.some((r) => r.toLowerCase() === normalized);
}

/**
 * Only show role badges for Admin, Manager, Supervisor, and Cashier (case-insensitive).
 * Customers see no role badge on storefront components.
 */
export function shouldShowRoleBadge(roleName) {
  return isStaffRole(roleName);
}

export function canSeeCostPrice(roleName) {
  return hasPermission(roleName, 'VIEW_COST_PRICE');
}

export function stripCostPrice(product, roleName) {
  if (!product) return product;
  if (canSeeCostPrice(roleName)) return product;
  const { CostPrice, ...rest } = product;
  return rest;
}

export function stripCostPrices(products, roleName) {
  if (!Array.isArray(products)) return [];
  if (canSeeCostPrice(roleName)) return products;
  return products.map(({ CostPrice, ...rest }) => rest);
}

/**
 * Returns maximum allowed discount percentage for a role based on settings.
 * Admin & Manager can apply any valid discount up to 100%.
 */
export function getMaxDiscountPercent(roleName, settings = {}) {
  switch (roleName) {
    case ROLES.ADMIN:
    case ROLES.MANAGER:
      return 100;
    case ROLES.SUPERVISOR: {
      const val = Number(settings.SupervisorMaxDiscountPct);
      return Number.isFinite(val) ? Math.min(100, Math.max(0, val)) : 20;
    }
    case ROLES.CASHIER: {
      const val = Number(settings.CashierMaxDiscountPct);
      return Number.isFinite(val) ? Math.min(100, Math.max(0, val)) : 10;
    }
    default:
      return 0;
  }
}
