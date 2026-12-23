import { roundMoney } from './format.js';

export const EXCHANGE_WINDOW_DAYS = 7;

/**
 * Hygiene-restricted categories (e.g. "Accessories & Makeup").
 * Items in these categories cannot be exchanged unless staff mark them defective on arrival.
 */
export function isHygieneRestrictedCategory(categoryName) {
  const normalized = String(categoryName || '').trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized.includes('makeup') ||
    normalized.includes('cosmetic') ||
    normalized.includes('accessor')
  );
}

/**
 * Compute the net amount actually paid by the customer for a quantity of an order line item,
 * proportionally allocating any order-level discount across the order subtotal.
 */
export function calculatePaidAmountForItem({ orderSubTotal, orderDiscount, unitPrice, quantity }) {
  const grossLine = roundMoney(Number(unitPrice || 0) * Number(quantity || 0));
  const subTotal = Number(orderSubTotal || 0);
  const discount = Math.max(0, Number(orderDiscount || 0));

  if (subTotal <= 0 || discount <= 0) {
    return grossLine;
  }

  const ratio = Math.min(1, discount / subTotal);
  const allocatedDiscount = roundMoney(grossLine * ratio);
  return roundMoney(Math.max(0, grossLine - allocatedDiscount));
}

/**
 * Returns true if the order timestamp falls within the 7-day exchange window.
 * Note: Online orders currently use OrderDate until OrderMeta.DeliveredAt is added.
 */
export function isWithinExchangeWindow(referenceDate, now = new Date()) {
  if (!referenceDate) return false;
  const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  if (Number.isNaN(ref.getTime())) return false;
  const elapsedMs = now.getTime() - ref.getTime();
  const maxMs = EXCHANGE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return elapsedMs >= -60000 && elapsedMs <= maxMs;
}
