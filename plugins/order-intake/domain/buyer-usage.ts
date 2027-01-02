import type { AppliedOfferRecord } from './rows';

/**
 * How often a buyer used each of `offerIds`, from the `appliedOffers` of the buyer's orders (D3416): one use per record.
 * An offer that was never used is left out, as the offers' per-buyer usage port expects.
 */
export function perBuyerUsesOf(
  orders: readonly (readonly Pick<AppliedOfferRecord, 'offerId'>[])[],
  offerIds: readonly string[],
): ReadonlyMap<string, number> {
  const wanted = new Set(offerIds);
  const uses = new Map<string, number>();
  for (const record of orders.flat()) {
    if (!wanted.has(record.offerId)) continue;
    uses.set(record.offerId, (uses.get(record.offerId) ?? 0) + 1);
  }
  return uses;
}
