import { type ExchangeOutcome, type ExchangeReason, goodsPlaceOf } from '@cod/shared';
import type { EarlierParcel } from './ports/exchanges.port';
import type { ReturnedOrder } from './ports/returned-orders.port';
import type { ReturnRecord } from './ports/returns-store.port';
import { isInProgress } from './return-state';
import { unitsLeftOf } from './units';

/** An exchange of the order placed before: what became of it, and where its parcels are. */
export interface EarlierExchange {
  readonly outcome: ExchangeOutcome;
  readonly parcel: EarlierParcel;
}

/** What decides whether an order can be exchanged (D5309). */
export interface ExchangeStanding {
  readonly order: Pick<ReturnedOrder, 'status' | 'deliveredAt' | 'returnedAt' | 'lostAt' | 'items'>;
  /** The order's returns, once its planned one is settled. */
  readonly returns: readonly Pick<ReturnRecord, 'kind' | 'state' | 'items'>[];
  /** Null when no parcel of the order was delivered. */
  readonly delivered: { readonly canExchange: boolean } | null;
  readonly earlier: readonly EarlierExchange[];
}

/** The rules of an exchange in the order they are told: the first that `standing` breaks is the reason. */
const RULES: readonly (readonly [ExchangeReason, (standing: ExchangeStanding) => boolean])[] = [
  // Only `Delivered` itself: no move leaves that state, so none waits for the order while an exchange holds it.
  ['not-delivered', ({ order }) => order.status !== 'Delivered' || goodsPlaceOf(order) !== 'delivered'],
  ['no-parcel', ({ delivered }) => delivered === null],
  ['carrier-unsupported', ({ delivered }) => delivered?.canExchange !== true],
  ['already-exchanged', ({ earlier }) => earlier.some(({ outcome }) => outcome !== 'void')],
  // R18: an exchange thought void whose parcel is still out may be delivered after all, and its units credited twice.
  [
    'in-progress',
    ({ returns, earlier }) => returns.some(isInProgress) || earlier.some(({ parcel }) => parcel === 'travelling'),
  ],
  // R23: the same, but no wait need end it. Staff cannot record yet that the carrier has no such parcel (issue 661).
  ['parcel-unconfirmed', ({ earlier }) => earlier.some(({ parcel }) => parcel === 'unconfirmed')],
  ['nothing-left', ({ order, returns }) => ![...unitsLeftOf(order.items, returns).values()].some((left) => left > 0)],
];

/** Why the order cannot be exchanged now; null when it can. */
export const exchangeRefusalOf = (standing: ExchangeStanding): ExchangeReason | null =>
  RULES.find(([, breaks]) => breaks(standing))?.[0] ?? null;
