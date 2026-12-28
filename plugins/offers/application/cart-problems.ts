import { cartLineOf, type PackProblem, type QuoteRequest } from '@cod/shared';
import { type AcceptedContents, packProblemsOf } from '../domain/pack-contents';
import type { LoadedCart } from '../domain/ports/pricing-snapshot-source.port';

/** How the packs of a cart are read: compared with the pack of today, or not at all for what an order already holds. */
export interface ContentsCheck {
  readonly contents: 'checked' | 'history';
  readonly accepted: readonly AcceptedContents[];
}

/**
 * What the packs of the request are refused for: its lines as they were sent, without those the gate refused and the
 * packs asked for as add-ons, which are never priced (D6718).
 */
export function cartProblemsOf(
  { lines, addons }: QuoteRequest,
  { packs, liveAcceptedIds, unavailableVariantIds }: LoadedCart,
  { contents, accepted }: ContentsCheck,
): PackProblem[] {
  if (contents === 'history') return [];
  const pricedAddons = addons.filter(({ variantId }) => !packs.has(variantId));
  const sold = [...lines, ...pricedAddons]
    .filter(({ variantId }) => !unavailableVariantIds.includes(variantId))
    .map(cartLineOf);
  return packProblemsOf({ lines: sold, packs, accepted, liveAcceptedIds });
}
