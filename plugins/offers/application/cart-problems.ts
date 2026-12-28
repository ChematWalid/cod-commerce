import { cartLineOf, type PackProblem, type QuoteRequest } from '@cod/shared';
import { type AcceptedContents, packProblemsOf } from '../domain/pack-contents';
import type { LoadedCart } from '../domain/ports/pricing-snapshot-source.port';

export interface ContentsCheck {
  readonly contents: 'checked' | 'history';
  readonly accepted: readonly AcceptedContents[];
}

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
