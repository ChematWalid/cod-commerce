import type { LineProblemReason, PublicQuote, StorefrontCartQuoteBodyInput } from '@cod/shared';
import type { LiveQuoteSnapshot } from '../checkout/live-quote';
import type { CartLine } from '../client/cart-store';
import { isolated } from '../i18n/bidi';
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
  readonly problems: readonly LineProblemReason[];
}

type QuoteLine = PublicQuote['lines'][number];

/** The line the buyer added for `variantId`: a gift or add-on line of the same variant is the offer's, not theirs. */
function boughtLineOf(quote: PublicQuote | null, variantId: string): QuoteLine | undefined {
  return quote?.lines.find(
    (line) => line.variantId === variantId && line.giftOf === undefined && line.addonOf === undefined,
  );
}

const problemsOf = (quote: PublicQuote | null, variantId: string): LineProblemReason[] => [
  ...new Set(quote?.lineProblems.filter((problem) => problem.variantId === variantId).map(({ reason }) => reason)),
];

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
    problems: problemsOf(quote, variantId),
  }));
}

export function blockingLineOf(
  views: readonly CartLineView[],
  { status, body: quotedBody }: LiveQuoteSnapshot,
  body: StorefrontCartQuoteBodyInput | null,
): CartLineView | undefined {
  const isForThisCart = status === 'ready' && JSON.stringify(quotedBody) === JSON.stringify(body);
  return isForThisCart ? views.find(({ problems }) => problems.length > 0) : undefined;
}

/**
 * A line's name as the cart and the summary write it ("Wool Scarf · Red"); the name alone without a variant label.
 * Each part is isolated, so a Latin name beside an Arabic option keeps the separator between them.
 */
export function lineTitle({ name, variantLabel }: Pick<CartLineView, 'name' | 'variantLabel'>): string {
  return [name, variantLabel]
    .filter((part) => part !== '')
    .map(isolated)
    .join(DISPLAY_NAME_SEPARATOR);
}

/** The summary name of each cart line ("Wool Scarf · Red"), by variant id; `fallbackName` for a line without one. */
export function lineNamesOf(lines: readonly CartLine[], fallbackName: string): Readonly<Record<string, string>> {
  const entries = lines.map(
    ({ variantId, display }) => [variantId, lineTitle(display ?? { name: fallbackName, variantLabel: '' })] as const,
  );
  return Object.fromEntries(entries);
}
