import type { PublicQuote } from '@cod/shared';
import type { CartLine } from '../client/cart-store';
import { DISPLAY_NAME_SEPARATOR } from './constants';

/** A cart line as the cart page shows it: the snapshot's names and image, and the quote's price for it. */
export interface CartLineView {
  readonly variantId: string;
  readonly quantity: number;
  readonly name: string;
  readonly variantLabel: string;
  /** A storage path (D3209), or none. */
  readonly image: string | null;
  /** The quote line's `totalPrice`; none before a quote or when the quote does not price this variant. */
  readonly totalPrice: number | null;
}

type QuoteLine = PublicQuote['lines'][number];

/** The line the buyer added for `variantId`: a gift or add-on line of the same variant is the offer's, not theirs. */
function boughtLineOf(quote: PublicQuote | null, variantId: string): QuoteLine | undefined {
  return quote?.lines.find(
    (line) => line.variantId === variantId && line.giftOf === undefined && line.addonOf === undefined,
  );
}

/**
 * The cart lines with what the page shows for each. Every price is a quote field, read by variant id (ADR 0017); a
 * line stored without a snapshot shows `fallbackName`.
 */
export function cartLineViews(
  lines: readonly CartLine[],
  quote: PublicQuote | null,
  fallbackName: string,
): CartLineView[] {
  return lines.map(({ variantId, quantity, display }) => ({
    variantId,
    quantity,
    name: display?.name ?? fallbackName,
    variantLabel: display?.variantLabel ?? '',
    image: display?.image ?? null,
    totalPrice: boughtLineOf(quote, variantId)?.totalPrice ?? null,
  }));
}

/** A line's name as the cart and the summary write it ("Wool Scarf · Red"); the name alone without a variant label. */
export function lineTitle({ name, variantLabel }: Pick<CartLineView, 'name' | 'variantLabel'>): string {
  return [name, variantLabel].filter((part) => part !== '').join(DISPLAY_NAME_SEPARATOR);
}

/** The summary name of each cart line ("Wool Scarf · Red"), by variant id; `fallbackName` for a line without one. */
export function lineNamesOf(lines: readonly CartLine[], fallbackName: string): Readonly<Record<string, string>> {
  const entries = lines.map(
    ({ variantId, display }) => [variantId, lineTitle(display ?? { name: fallbackName, variantLabel: '' })] as const,
  );
  return Object.fromEntries(entries);
}
