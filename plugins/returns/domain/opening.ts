import { RETURN_ERROR_CODES as C, type ReturnableStatus, goodsPlaceOf } from '@cod/shared';
import { ReturnRefusalError } from './errors';
import type { OpenSkipReason, ReturnedOrder } from './ports/returned-orders.port';
import type { NewReturn, ReturnRecord } from './ports/returns-store.port';
import { holdsUnits, isInProgress } from './return-state';
import { allLeftOf, areLeft, chosenOf, type ChosenUnits, type ExpectedUnits, unitsLeftOf } from './units';

/** What a member's request opens. */
export interface AskedReturn {
  readonly kind: 'undelivered' | 'after-delivery';
  readonly items: readonly ExpectedUnits[];
}

/** The return of the order's own undelivered parcel; one staff cancelled does not count (R18). */
export const undeliveredOf = (returns: readonly ReturnRecord[]): ReturnRecord | undefined =>
  returns.find((record) => record.kind === 'undelivered' && holdsUnits(record));

/** Whether nothing of the order is in progress and every one of `items` is still left. */
export const canTakeAgain = (
  order: ReturnedOrder,
  returns: readonly ReturnRecord[],
  { items }: Pick<ReturnRecord, 'items'>,
): boolean => !returns.some(isInProgress) && areLeft(items, unitsLeftOf(order.items, returns));

/** An open return of `order` that no parcel and nobody opened yet. */
export const newReturnOf = ({ id, storeId }: ReturnedOrder, items: readonly ExpectedUnits[]) =>
  ({
    storeId,
    codOrderId: id,
    kind: 'after-delivery',
    state: 'open',
    parcelId: null,
    exchangeOrderId: null,
    openedAt: null,
    openedById: null,
    items,
  }) satisfies NewReturn;

const cannotComeBack = (order: ReturnedOrder): boolean => ['away', 'lost'].includes(goodsPlaceOf(order));

/** Whether something of the order can come back now, or why not. */
export function statusOf(
  order: ReturnedOrder,
  returns: readonly ReturnRecord[],
  left: ReadonlyMap<string, number>,
): ReturnableStatus {
  if (cannotComeBack(order)) return 'not-delivered';
  if (returns.some(isInProgress)) return 'in-progress';
  return [...left.values()].some((units) => units > 0) ? 'ok' : 'nothing-left';
}

/** The `chosen` units, when nothing of the order is in progress. @throws {ReturnRefusalError} */
export function takenOf(
  order: ReturnedOrder,
  returns: readonly ReturnRecord[],
  chosen: readonly ChosenUnits[],
): ExpectedUnits[] {
  if (returns.some(isInProgress)) throw new ReturnRefusalError(C.IN_PROGRESS);
  return chosenOf(order.items, unitsLeftOf(order.items, returns), chosen);
}

/** Whether a member's return takes every unit left, whatever they choose: it came back, and nobody heard yet. */
export const takesEveryUnit = (order: ReturnedOrder, returns: readonly ReturnRecord[]): boolean =>
  goodsPlaceOf(order) === 'back' && undeliveredOf(returns) === undefined;

/** The return a member's request opens. @throws {ReturnRefusalError} */
export function askedOf(
  order: ReturnedOrder,
  returns: readonly ReturnRecord[],
  chosen: readonly ChosenUnits[],
): AskedReturn {
  if (cannotComeBack(order)) throw new ReturnRefusalError(C.NOT_DELIVERED);
  if (!takesEveryUnit(order, returns)) return { kind: 'after-delivery', items: takenOf(order, returns, chosen) };
  const everything = allLeftOf(order.items, unitsLeftOf(order.items, returns));
  return { kind: 'undelivered', items: takenOf(order, returns, everything) };
}

/** Why the order gets no return of an undelivered parcel now; undefined when it does. */
export function skipReasonOf(
  order: ReturnedOrder | null,
  returns: readonly ReturnRecord[],
): OpenSkipReason | undefined {
  if (order === null) return 'not-found';
  if (goodsPlaceOf(order) !== 'back') return 'not-returned';
  if (undeliveredOf(returns) !== undefined) return 'already-opened';
  if (returns.some(isInProgress)) return 'in-progress';
  return allLeftOf(order.items, unitsLeftOf(order.items, returns)).length === 0 ? 'nothing-left' : undefined;
}
