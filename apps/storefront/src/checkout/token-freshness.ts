import { REQUOTE_MARGIN_MS } from './constants';
import type { LiveQuoteSnapshot } from './live-quote';

/** The times token freshness reads, in milliseconds since the epoch. */
export interface TokenTimes {
  /** The token's expiry, on the server clock. */
  readonly expiresAt: number;
  /** The `Date` of the answer that carried it, on the server clock. */
  readonly serverDate: number;
  /** When that answer arrived, on the device clock. */
  readonly receivedAt: number;
  /** Now, on the device clock. */
  readonly now: number;
}

/**
 * Whether a quote token still has at least `REQUOTE_MARGIN_MS` left (D3315). Its lifetime is read on the server clock
 * and the time since it arrived on the device clock, so a skewed device clock cancels out. An unreadable time is
 * stale: re-quoting costs one call, a stale post costs the buyer a refusal.
 */
export function isTokenFresh({ expiresAt, serverDate, receivedAt, now }: TokenTimes): boolean {
  const remaining = expiresAt - serverDate - (now - receivedAt);
  return Number.isFinite(remaining) && remaining >= REQUOTE_MARGIN_MS;
}

/** Whether the held quote's token is fresh at `now` (device clock); a quote without a token or a `Date` is stale. */
export function isHeldQuoteFresh(held: LiveQuoteSnapshot, now: number): boolean {
  const { quote, serverDate, receivedAt } = held;
  if (
    quote === null ||
    quote.quoteToken === null ||
    quote.expiresAt === null ||
    serverDate === null ||
    receivedAt === null
  ) {
    return false;
  }
  return isTokenFresh({ expiresAt: Date.parse(quote.expiresAt), serverDate: Date.parse(serverDate), receivedAt, now });
}
