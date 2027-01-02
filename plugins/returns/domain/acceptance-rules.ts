import {
  ACCEPTANCE_ERROR_CODES as A,
  acceptanceAsksOf,
  type AcceptanceBlock,
  type AcceptanceForm,
  acceptedTotalOf,
  returnedUnitIdOf,
} from '@cod/shared';
import { ReturnRefusalError } from './errors';
import type { ReturnedOrder } from './ports/returned-orders.port';
import type { ReturnRecord } from './ports/returns-store.port';
import { holdsUnits, isInProgress } from './return-state';
import type { ChosenUnits } from './units';

export interface AcceptanceStanding {
  readonly order: ReturnedOrder;
  /** The order's returns, once its planned one is settled. */
  readonly returns: readonly Pick<ReturnRecord, 'kind' | 'state'>[];
  readonly mayStillArrive: boolean;
  readonly hasLiveExchange: boolean;
}

/** What an acceptance says of an order: the worth of what was kept, that all of it was, or the cash of a parcel that came back. */
export interface WantedAcceptance {
  readonly acceptedTotal: number | null;
  readonly returnedCash: number | null;
  readonly keptEverything: boolean;
  readonly kept: ReadonlyMap<string, number>;
}

interface TypedAcceptance {
  readonly kept: readonly ChosenUnits[];
  readonly cash?: number | undefined;
}

type Rule = readonly [Exclude<AcceptanceBlock, 'not-now'>, (standing: AcceptanceStanding) => boolean];

export const isExchange = ({ exchangeCredit }: Pick<ReturnedOrder, 'exchangeCredit'>): boolean =>
  exchangeCredit !== null;

/** A parcel that came back was kept by nobody: only what the buyer paid is left to ask (D6621). */
export const asksOf = (order: ReturnedOrder): AcceptanceForm['asks'] => acceptanceAsksOf(order) ?? 'kept-units';

const STANDS_BESIDE: readonly ReturnRecord['kind'][] = ['refused', 'after-delivery'];

const holdsTheSameUnits = (record: Pick<ReturnRecord, 'kind' | 'state'>): boolean =>
  isInProgress(record) || (holdsUnits(record) && !STANDS_BESIDE.includes(record.kind));

const CASH_RULES: readonly Rule[] = [
  ['parcel-travelling', ({ mayStillArrive }) => mayStillArrive],
  ['collected', ({ order }) => order.payoutState !== null],
];
const KEPT_RULES: readonly Rule[] = [
  ['not-delivered', ({ order }) => acceptanceAsksOf(order) === null],
  ['parcel-travelling', ({ mayStillArrive }) => mayStillArrive],
  ['exchanged', ({ hasLiveExchange }) => hasLiveExchange],
  ['in-progress', ({ returns }) => returns.some(holdsTheSameUnits)],
  ['collected', ({ order }) => order.payoutState !== null],
];

/** Why what the buyer kept or paid cannot change now; null when it can (D6605). */
export function acceptanceBlockOf(standing: AcceptanceStanding): Rule[0] | null {
  const rules = asksOf(standing.order) === 'cash-only' ? CASH_RULES : KEPT_RULES;
  return rules.find(([, breaks]) => breaks(standing))?.[0] ?? null;
}

/** A first answer that everything was kept and paid changes no amount, so a payout never stands in its way (D6928). */
export const takesOnlyEverything = (standing: AcceptanceStanding): boolean =>
  acceptanceBlockOf(standing) === 'collected' &&
  standing.order.acceptanceId === null &&
  asksOf(standing.order) === 'kept-units';

export const keptOf = ({ items }: Pick<ReturnedOrder, 'items'>): ReadonlyMap<string, number> =>
  new Map(items.map(({ id, quantity, acceptedQuantity }) => [id, acceptedQuantity ?? quantity]));

export const everythingOf = ({ items }: Pick<ReturnedOrder, 'items'>): ReadonlyMap<string, number> =>
  new Map(items.map(({ id, quantity }) => [id, quantity]));

export const itemsKept = ({ items }: Pick<ReturnedOrder, 'items'>, kept: ReadonlyMap<string, number>) =>
  items.map((item) => ({ ...item, acceptedQuantity: kept.get(item.id) ?? item.quantity }));

/** Every unit of the order once, never more than was ordered. @throws {ReturnRefusalError} */
function namedUnitsOf(order: ReturnedOrder, kept: readonly ChosenUnits[]): ReadonlyMap<string, number> {
  const named = new Map(kept.map((units) => [returnedUnitIdOf(units), units]));
  const isWhole = order.items.every(({ id, itemId, quantity }) => {
    const units = named.get(id);
    return units !== undefined && units.itemId === itemId && units.quantity <= quantity;
  });
  if (!isWhole || kept.length !== order.items.length) throw new ReturnRefusalError(A.UNITS);
  return new Map([...named].map(([id, { quantity }]) => [id, quantity]));
}

const isAllKept = ({ items }: ReturnedOrder, kept: ReadonlyMap<string, number>): boolean =>
  items.every(({ id, quantity }) => kept.get(id) === quantity);

/** The kept units, when some and not all of the order were kept. @throws {ReturnRefusalError} */
export function partlyKeptOf(order: ReturnedOrder, typed: readonly ChosenUnits[]): ReadonlyMap<string, number> {
  const kept = namedUnitsOf(order, typed);
  if (isAllKept(order, kept)) throw new ReturnRefusalError(A.EVERYTHING);
  if ([...kept.values()].every((units) => units === 0)) throw new ReturnRefusalError(A.NOTHING);
  return kept;
}

function cashOf(order: ReturnedOrder, cash: number | undefined): number {
  if (cash === undefined || cash < 0 || cash > order.total) throw new ReturnRefusalError(A.CASH);
  return cash;
}

function exchangeTotalOf(order: ReturnedOrder, cash: number | undefined, kept: ReadonlyMap<string, number>): number {
  if (cash !== undefined) throw new ReturnRefusalError(A.CASH);
  return acceptedTotalOf(order, itemsKept(order, kept));
}

const wholeCashOf = (order: ReturnedOrder): number | undefined => (isExchange(order) ? undefined : order.total);

const saysEverythingPaid = (order: ReturnedOrder, { kept, cash }: TypedAcceptance): boolean =>
  cash === wholeCashOf(order) && isAllKept(order, namedUnitsOf(order, kept));

/** What staff typed, as it stands on the order; an exchange's worth is worked out, never typed (D6603). @throws {ReturnRefusalError} */
export function wantedOf(order: ReturnedOrder, { kept: typed, cash }: TypedAcceptance): WantedAcceptance {
  if (asksOf(order) === 'cash-only') {
    if (typed.length > 0) throw new ReturnRefusalError(A.UNITS);
    return { acceptedTotal: null, returnedCash: cashOf(order, cash), keptEverything: false, kept: new Map() };
  }
  if (saysEverythingPaid(order, { kept: typed, cash })) {
    return { acceptedTotal: null, returnedCash: null, keptEverything: true, kept: everythingOf(order) };
  }
  const kept = partlyKeptOf(order, typed);
  const acceptedTotal = isExchange(order) ? exchangeTotalOf(order, cash, kept) : cashOf(order, cash);
  return { acceptedTotal, returnedCash: null, keptEverything: false, kept };
}

/** Whether `typed` is what stands already: the answer to a request sent twice (D6607). */
export function repeatsWhatStands(order: ReturnedOrder, { kept, cash }: TypedAcceptance): boolean {
  if (order.acceptanceId === null) return false;
  const typedCash =
    isExchange(order) && order.returnedCash === null
      ? undefined
      : (order.returnedCash ?? order.acceptedTotal ?? order.total);
  if (cash !== typedCash) return false;
  if (order.returnedCash !== null) return kept.length === 0;
  const standing = keptOf(order);
  return (
    kept.length === standing.size && kept.every((units) => standing.get(returnedUnitIdOf(units)) === units.quantity)
  );
}
