import type { Quote } from '@cod/shared';
import {
  BUYER_HISTORY_ADDON_REJECT_REASONS,
  BUYER_HISTORY_CODE_REJECT_REASONS,
  BUYER_HISTORY_SKIP_REASONS,
} from './constants';
import type { VerifiedQuoteToken } from './intake';
import type { AppliedOfferRecord } from './rows';

/** What the pricing decision reads of a verified token. */
export type PricedToken = Pick<VerifiedQuoteToken, 'historyPriced' | 'total' | 'applied' | 'delivery'>;

/** The fresh quote cannot be ordered at all: delivery unresolved, a line unavailable, or no token issued (D2425). */
const unorderable = (quote: Quote): boolean =>
  !quote.delivery.resolved || !quote.available || quote.unavailableVariantIds.length > 0 || quote.quoteToken === null;

const isOneOf = (reasons: readonly string[], reason: string): boolean => reasons.includes(reason);

/** Whether the history quote drops the offer `use` because of who the buyer is (its audience or per-buyer limit). */
function droppedForBuyer(use: AppliedOfferRecord, historyQuote: Quote): boolean {
  const skipped = historyQuote.skipped.some(
    (skip) => skip.offerId === use.offerId && isOneOf(BUYER_HISTORY_SKIP_REASONS, skip.reason),
  );
  const codeRejected = historyQuote.rejectedCodes.some(
    (reject) => reject.code === use.code && isOneOf(BUYER_HISTORY_CODE_REJECT_REASONS, reject.reason),
  );
  const addonRejected = historyQuote.rejectedAddons.some(
    (reject) => reject.offerId === use.offerId && isOneOf(BUYER_HISTORY_ADDON_REJECT_REASONS, reject.reason),
  );
  return skipped || codeRejected || addonRejected;
}

/**
 * Whether an offer the token applied is now dropped for the buyer's audience or per-buyer limit: the history the
 * token was priced with, if any, has moved on. Without this, every 409 answer would hand out a fresh history-priced
 * token that could spend a once-per-buyer offer again.
 */
function droppedAnOfferForBuyer(token: PricedToken, historyQuote: Quote): boolean {
  const stillApplied = new Set(historyQuote.applied.map((use) => use.offerId));
  return token.applied.some((use) => !stillApplied.has(use.offerId) && droppedForBuyer(use, historyQuote));
}

/**
 * Whether intake honours a verified token or answers 409 with the history-priced quote (D3404). It refuses when the
 * history quote cannot be ordered (rules a and b), when the token was priced without the buyer's history and that
 * history changes the total (rule c, #322), and for every token when an offer it applied is now dropped for the
 * buyer's audience or per-buyer limit (rule d): a history-priced token's history has moved on since it was signed,
 * and for a token signed with an unresolved delivery (rule e, #358): its shipping 0 is no price, even when the
 * destination resolves by now. A token without the claim (signed before it existed) is not refused for it.
 * Otherwise the order is placed at the token's prices, merchant price drift included (ADR 0004).
 */
export function decideIntakePricing(
  token: PricedToken,
  historyQuote: Quote,
  newBuyerQuote: Quote,
): 'honour' | 'mismatch' {
  if (unorderable(historyQuote) || droppedAnOfferForBuyer(token, historyQuote)) return 'mismatch';
  if (token.delivery === 'unresolved') return 'mismatch';
  if (!token.historyPriced && historyQuote.total !== newBuyerQuote.total) return 'mismatch';
  return 'honour';
}

/** An honoured token whose recompute differs from its total `t`: a price drift to count, never to refuse (D3418). */
export const quoteDrifted = (token: PricedToken, historyQuote: Quote): boolean => historyQuote.total !== token.total;

/**
 * Whether a verified token can carry a hold's totals (#358): only when it says the fee table priced its destination at
 * signing; an `unsigned` token (from before the claim) is not trusted with a hold either.
 * An unresolved delivery signs shipping 0, and a hold gets no engine work (D3439), so holding it would record a free
 * delivery to a place the store does not serve; it is refused like a hold without a token (D3441).
 */
export const holdableToken = (token: Pick<VerifiedQuoteToken, 'delivery'>): boolean => token.delivery === 'resolved';
