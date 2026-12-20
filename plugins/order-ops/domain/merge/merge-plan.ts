import { type CodOrderState, MAX_LINE_QUANTITY, MAX_QUOTE_LINES } from '@cod/shared';
import { type EditItem, mergedByVariant, storedCartOf } from '../edit/cart';
import { OrderMergeNoTwinError, OrderMergeNotPendingError, OrderMergeTooLargeError } from './errors';

/** One order of a merge as read under both order-row locks: its row facts and its read-model lines. */
export interface MergeSide {
  /** The public id (ADR 0003). */
  readonly id: string;
  readonly orderNumber: string | null;
  readonly storeId: string;
  readonly status: CodOrderState;
  readonly createdAt: Date;
  readonly phoneE164: string;
  readonly items: readonly EditItem[];
}

/** The kept and the merged order, the kept order's edited cart and the merged one's cancel note (D4801, D4802). */
export interface MergePlan {
  readonly kept: MergeSide;
  readonly merged: MergeSide;
  /** Both carts summed by variant, the kept order's variants first, gift units included. */
  readonly lines: readonly { readonly variantId: string; readonly quantity: number }[];
  /** Names the kept order, so the cancelled one points at it. */
  readonly cancelNote: string;
}

const byNumericId = (left: string, right: string): number => {
  const [l, r] = [BigInt(left), BigInt(right)];
  if (l === r) return 0;
  return l < r ? -1 : 1;
};

const isOlder = (left: MergeSide, right: MergeSide): boolean => {
  const delta = left.createdAt.getTime() - right.createdAt.getTime();
  return delta === 0 ? byNumericId(left.id, right.id) < 0 : delta < 0;
};

/** Same store, phone and a shared variant: the detection predicate without its window, which the read applies. */
const areTwins = (left: MergeSide, right: MergeSide): boolean =>
  left.storeId === right.storeId &&
  left.phoneE164 === right.phoneE164 &&
  left.items.some((item) => right.items.some((other) => other.variantId === item.variantId));

/** The public number of an order; its id before a number is given. */
export const orderNumberOf = (side: Pick<MergeSide, 'id' | 'orderNumber'>): string => side.orderNumber ?? side.id;

/**
 * How `clicked` and its `twin` merge: the older one (tie: lower id) is kept (D4801).
 *
 * @throws {OrderMergeNoTwinError} for one order twice, or two orders that are not twins.
 * @throws {OrderMergeNotPendingError} when either order is no longer pending.
 * @throws {OrderMergeTooLargeError} when the summed cart goes over the quote bounds (D2429).
 */
export function mergePlanOf(clicked: MergeSide, twin: MergeSide): MergePlan {
  if (clicked.id === twin.id) throw new OrderMergeNoTwinError();
  if (clicked.status !== 'Pending' || twin.status !== 'Pending') throw new OrderMergeNotPendingError();
  if (!areTwins(clicked, twin)) throw new OrderMergeNoTwinError();
  const [kept, merged] = isOlder(twin, clicked) ? [twin, clicked] : [clicked, twin];
  const lines = mergedByVariant([...storedCartOf(kept.items).lines, ...storedCartOf(merged.items).lines]);
  // The edit skips the request schema, so the engine would throw an unmapped `pricing.invalid-request` (500).
  if (lines.length > MAX_QUOTE_LINES || lines.some((line) => line.quantity > MAX_LINE_QUANTITY)) {
    throw new OrderMergeTooLargeError();
  }
  return { kept, merged, lines, cancelNote: orderNumberOf(kept) };
}

/** Orders in the order their Vendure rows are locked: ascending by number, so two merges never deadlock (D4809). */
export const lockOrderOf = <T extends { readonly orderId: string }>(orders: readonly T[]): T[] =>
  [...orders].sort((left, right) => byNumericId(left.orderId, right.orderId));
