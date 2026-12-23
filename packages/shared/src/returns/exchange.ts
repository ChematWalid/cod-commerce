import type { CodOrderState } from '../orders/status-map';

/** What became of an exchange's parcel (D5322): `void` is an exchange that did not happen. */
export type ExchangeOutcome = 'pending' | 'delivered' | 'void';

/** The facts of the exchange order that decide its outcome. */
export interface ExchangeFacts {
  readonly status: CodOrderState;
  readonly deliveredAt: Date | null;
  readonly returnedAt: Date | null;
  /** Set while a parcel is at a carrier: a cancelled order's may still be delivered. */
  readonly dispatchedAt: Date | null;
}

/** The outcome of an exchange, first match: one delivered and brought back later stays delivered (D5322). */
export function exchangeOutcomeOf({ status, deliveredAt, returnedAt, dispatchedAt }: ExchangeFacts): ExchangeOutcome {
  if (deliveredAt !== null || status === 'Delivered') return 'delivered';
  if (returnedAt !== null || status === 'Returned') return 'void';
  return status === 'Cancelled' && dispatchedAt === null ? 'void' : 'pending';
}
