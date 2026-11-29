import type { DeliveryType, PublicQuote } from '@cod/shared';
import type { LiveQuoteSnapshot } from './live-quote';

/** The method a snapshot was priced for, read from its own body; `null` without a destination. */
function bodyDeliveryType(snapshot: LiveQuoteSnapshot): DeliveryType | null {
  const destination = snapshot.body?.destination;
  if (destination === undefined || destination === null) return null;
  return destination.stopdesk ? 'desk' : 'home';
}

function isNewer(candidate: LiveQuoteSnapshot, held: LiveQuoteSnapshot | undefined): boolean {
  return held === undefined || (candidate.receivedAt ?? 0) > (held.receivedAt ?? 0);
}

/**
 * The price on each delivery radio (D3301). A price goes to the radio of the method its quote was priced for, never
 * to the one the form now selects: after a swap, a machine still holds the previous method's quote until its new
 * call answers. When two quotes price the same method, the newer one wins.
 */
export function radioPrices(
  snapshots: readonly LiveQuoteSnapshot[],
  priceOf: (quote: PublicQuote) => string | null,
): Record<DeliveryType, string | null> {
  const byType: Partial<Record<DeliveryType, LiveQuoteSnapshot>> = {};
  for (const snapshot of snapshots) {
    const type = bodyDeliveryType(snapshot);
    if (type !== null && snapshot.quote !== null && isNewer(snapshot, byType[type])) byType[type] = snapshot;
  }
  const price = (held: LiveQuoteSnapshot | undefined): string | null =>
    held === undefined || held.quote === null ? null : priceOf(held.quote);
  return { home: price(byType.home), desk: price(byType.desk) };
}

/**
 * Whether a snapshot's amounts belong to `deliveryType`: false while it still holds the other method's quote, so the
 * summary hides its delivery and totals until the new quote answers. A quote with no destination has no method.
 */
export function quotesDeliveryType(snapshot: LiveQuoteSnapshot, deliveryType: DeliveryType): boolean {
  const quoted = bodyDeliveryType(snapshot);
  return quoted === null || quoted === deliveryType;
}
