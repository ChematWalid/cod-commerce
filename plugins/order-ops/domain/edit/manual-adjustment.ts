import type { OrderTotals } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from '../constants';
import { OrderEditRefusedError } from './errors';

/*
 * The one place the engine's answer meets what agents add by hand (D4303). `repriceOrder` knows nothing of manual
 * discount rows or a typed shipping price, so preview, the `expectedTotal` check, upsell deltas and the audit diff all
 * take the engine's totals through these functions.
 */

/** What an order's money carries beyond the engine: the sum of its manual discount rows and a typed shipping price. */
export interface ManualAdjustment {
  readonly discount: number;
  /** The shipping price an agent typed (`shippingPriceSource: 'manual'`); null when the engine's quote stands. */
  readonly shippingOverride: number | null;
}

/** The engine's totals of one cart, whole DZD: `total = subtotal − discountTotal + shipping` (D2415). */
export interface EngineTotals {
  readonly subtotal: number;
  readonly discountTotal: number;
  readonly shipping: number;
  readonly total: number;
}

/** The order's totals with the manual discounts taken off and the typed shipping price in place of the quoted one. */
export function adjustedTotalsOf(engine: EngineTotals, adjustment: ManualAdjustment): OrderTotals {
  const shipping = adjustment.shippingOverride ?? engine.shipping;
  return {
    goods: engine.subtotal,
    shipping,
    discounts: engine.discountTotal + adjustment.discount,
    total: engine.total - adjustment.discount + shipping - engine.shipping,
  };
}

/** The stored total as the engine would have priced it: Vendure's total with the manual discounts given back. */
export const engineStoredTotalOf = (storedTotal: number, adjustment: ManualAdjustment): number =>
  storedTotal + adjustment.discount;

/**
 * Checks the manual discounts still fit the goods after the engine's discounts, so the buyer never pays less than the
 * shipping (re-checked on every edit: a quantity cut can break it).
 *
 * @throws {OrderEditRefusedError} `MANUAL_DISCOUNT_EXCEEDS_GOODS`.
 */
export function assertDiscountWithinGoods(engine: EngineTotals, adjustment: ManualAdjustment): void {
  if (adjustment.discount > engine.subtotal - engine.discountTotal) {
    throw new OrderEditRefusedError(ORDER_OPS_ERROR_CODES.MANUAL_DISCOUNT_EXCEEDS_GOODS);
  }
}

/** The manual part of the stored `quoteDiscounts`: the quote-discounts promotion sums every item's `amount`. */
export const MANUAL_DISCOUNT_KIND = 'manual';

/** The order's `quoteDiscounts` JSON: the engine's order discounts, plus one item for the manual rows' sum. */
export function quoteDiscountsWith(engineDiscounts: string, adjustment: ManualAdjustment): string {
  if (adjustment.discount === 0) return engineDiscounts;
  const parsed: unknown = JSON.parse(engineDiscounts);
  if (!Array.isArray(parsed)) throw new Error('The engine answered order discounts that are not a list');
  return JSON.stringify([...(parsed as unknown[]), { amount: adjustment.discount, kind: MANUAL_DISCOUNT_KIND }]);
}
