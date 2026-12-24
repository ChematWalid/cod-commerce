import type { ExchangeOutcome, ExchangeReason } from '@cod/shared';
import type { ReturnedOrder } from './ports/returned-orders.port';
import type { ReturnRecord } from './ports/returns-store.port';
import { goodsPlaceOf, isInProgress } from './return-state';
import { unitsLeftOf } from './units';

/** An exchange of the order placed before: what became of it, and whether a carrier may still deliver its parcel. */
export interface EarlierExchange {
  readonly outcome: ExchangeOutcome;
  readonly mayStillArrive: boolean;
}

/** What decides whether an order can be exchanged (D5309). */
export interface ExchangeStanding {
  readonly order: Pick<ReturnedOrder, 'status' | 'deliveredAt' | 'returnedAt' | 'items'>;
  /** The order's returns, once its planned one is settled. */
  readonly returns: readonly Pick<ReturnRecord, 'state' | 'items'>[];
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
    ({ returns, earlier }) => returns.some(isInProgress) || earlier.some(({ mayStillArrive }) => mayStillArrive),
  ],
  ['nothing-left', ({ order, returns }) => ![...unitsLeftOf(order.items, returns).values()].some((left) => left > 0)],
];

/** Why the order cannot be exchanged now; null when it can. */
export const exchangeRefusalOf = (standing: ExchangeStanding): ExchangeReason | null =>
  RULES.find(([, breaks]) => breaks(standing))?.[0] ?? null;
