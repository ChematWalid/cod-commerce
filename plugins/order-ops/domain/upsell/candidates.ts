import { MAX_LINE_QUANTITY, OFFER_OPTIONS_MAX } from '@cod/shared';
import type { EditItem } from '../edit/cart';

/** The quantities at which a product's live offers change its price or its delivery (D4304). */
export interface QuantityBreaks {
  /** Tier quantities of the product's active quantity offers. */
  readonly tiers: readonly number[];
  /** Piece counts from which an active free-delivery offer waives delivery. */
  readonly freeDeliveryAt: readonly number[];
}

/** No offer changes the product's price. */
export const NO_BREAKS: QuantityBreaks = { tiers: [], freeDeliveryAt: [] };

/** A quantity worth pricing for the agent: a tier, or a free-delivery threshold. */
export interface UpsellCandidate {
  readonly kind: 'tier' | 'free_delivery';
  readonly quantity: number;
}

/** The one cart line an upsell can raise. */
export interface UpsellLine {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
  readonly contents: EditItem['contents'];
}

/** The order's single line, or null when it holds several products, a gift or an add-on (D4304: `multi-line`). */
export function upsellLineOf(items: readonly EditItem[]): UpsellLine | null {
  const [line, ...others] = items;
  if (line === undefined || others.length > 0) return null;
  if (line.giftOfferId !== null || line.addonOfferId !== null) return null;
  const { variantId, productId, quantity, contents } = line;
  return { variantId, productId, quantity, contents };
}

/**
 * The quantities above `current` worth pricing, smallest first, at most {@link OFFER_OPTIONS_MAX} so one request runs
 * a bounded number of engine calls. A quantity that is both a tier and a threshold counts as a tier.
 */
export function candidatesOf(current: number, breaks: QuantityBreaks): UpsellCandidate[] {
  const kinds = new Map<number, UpsellCandidate['kind']>();
  for (const quantity of breaks.freeDeliveryAt) kinds.set(quantity, 'free_delivery');
  for (const quantity of breaks.tiers) kinds.set(quantity, 'tier');
  return [...kinds]
    .filter(([quantity]) => quantity > current && quantity <= MAX_LINE_QUANTITY)
    .sort(([a], [b]) => a - b)
    .slice(0, OFFER_OPTIONS_MAX)
    .map(([quantity, kind]) => ({ kind, quantity }));
}
