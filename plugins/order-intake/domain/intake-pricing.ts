import type { Quote } from '@cod/shared';
import type { VerifiedQuoteToken } from './intake';

/** What the pricing decision reads of a verified token. */
export type PricedToken = Pick<VerifiedQuoteToken, 'historyPriced' | 'total'>;

/** The fresh quote cannot be ordered at all: delivery unresolved, a line unavailable, or no token issued (D2425). */
const unorderable = (quote: Quote): boolean =>
  !quote.delivery.resolved || !quote.available || quote.unavailableVariantIds.length > 0 || quote.quoteToken === null;

/**
 * Whether intake honours a verified token or answers 409 with the history-priced quote (D3404). It refuses when the
 * history quote cannot be ordered (rules a and b), or when the token was priced without the buyer's history and that
 * history changes the total (rule c, #322). Otherwise the order is placed at the token's prices (ADR 0004).
 */
export function decideIntakePricing(
  token: PricedToken,
  historyQuote: Quote,
  newBuyerQuote: Quote,
): 'honour' | 'mismatch' {
  if (unorderable(historyQuote)) return 'mismatch';
  if (!token.historyPriced && historyQuote.total !== newBuyerQuote.total) return 'mismatch';
  return 'honour';
}

/** An honoured token whose recompute differs from its total `t`: a price drift to count, never to refuse (D3418). */
export const quoteDrifted = (token: PricedToken, historyQuote: Quote): boolean => historyQuote.total !== token.total;
