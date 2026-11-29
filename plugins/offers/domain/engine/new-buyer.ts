import { FIRST_ORDER_COUNT } from '../constants';
import type { PricingSnapshot } from '../snapshot';

/**
 * The snapshot as a buyer with no order and no per-buyer use sees it (D3317): audience `first` offers and per-buyer
 * limited offers price as for a new phone, audience `returning` offers never apply. The loader read no history for it.
 */
export const asNewBuyer = (snapshot: PricingSnapshot): PricingSnapshot => ({
  ...snapshot,
  buyerOrderCount: FIRST_ORDER_COUNT,
  perBuyerUsage: new Map(),
});
