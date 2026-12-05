import type { OfferOption, OfferOptions, UpsellUnavailableReason } from '@cod/shared';
import type { UpsellCandidate } from './candidates';

/** The order as stored: its units, its total (manual discounts off) and the shipping it charges, whole DZD. */
export interface StoredCart {
  readonly quantity: number;
  readonly total: number;
  readonly shipping: number;
}

/** A candidate priced as the edit would price it (the engine's total with the order's manual adjustment). */
export interface PricedCandidate extends UpsellCandidate {
  readonly total: number;
  readonly shipping: number;
}

const nowOf = (stored: StoredCart): OfferOption => ({
  kind: 'now',
  quantity: stored.quantity,
  total: stored.total,
  delta: 0,
  closest: false,
  freeDelivery: stored.shipping === 0,
});

/** A threshold candidate earns its row only when it frees a delivery the order still pays; a tier always does. */
const isWorthShowing = (stored: StoredCart, candidate: PricedCandidate): boolean =>
  candidate.kind === 'tier' || (candidate.shipping === 0 && stored.shipping !== 0);

/**
 * The upsell panel (D4304): the order now, and each priced candidate with its delta from the stored total (never from
 * the engine's re-price of the current cart, which may drift). The smallest quantity shown is the closest offer.
 */
export function offerOptionsOf(stored: StoredCart, priced: readonly PricedCandidate[]): OfferOptions {
  const options = priced
    .filter((candidate) => isWorthShowing(stored, candidate))
    .map(({ kind, quantity, total, shipping }, index): OfferOption => ({
      kind,
      quantity,
      total,
      delta: total - stored.total,
      closest: index === 0,
      freeDelivery: shipping === 0,
    }));
  return { now: nowOf(stored), options };
}

/** An order the upsell cannot raise: the order now, no option, and why. */
export const unavailableOptionsOf = (stored: StoredCart, unavailable: UpsellUnavailableReason): OfferOptions => ({
  now: nowOf(stored),
  options: [],
  unavailable,
});
