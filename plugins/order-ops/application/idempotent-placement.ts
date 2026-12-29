import { apiStatusOf, type OrderStatus } from '@cod/shared';
import { createHash } from 'node:crypto';
import { IdempotencyClaimUnfinishedError, IdempotencyKeyReusedError } from '../domain/errors';
import type { DashboardOrderRequestStore } from '../domain/ports/dashboard-order-request.port';
import type { PlacedOrder } from '../domain/ports/duplicate-order.port';
import type { ActionOrderReader } from '../domain/ports/order-actions.port';
import type { OrderFlowSignals, PlacementSource } from '../domain/ports/order-signals.port';
import { ORDER_OPS_SPANS, OUTCOME_REPLAY, OUTCOME_OK } from '../domain/signals/constants';
import { type ActionCaller, callerOrderOf } from './action-caller';
import { observeCall } from './signals/observe';

/** The order a dashboard create or duplicate placed (or placed earlier under the same key). */
export interface NewOrder {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
}

/** One dashboard placement under an idempotency key (D4300). */
export interface IdempotentPlacement {
  readonly key: string;
  /** Which dashboard flow places it, for the signals. */
  readonly source: PlacementSource;
  /** What the body applies to, kind included, e.g. `duplicate:<source id>` or `create:<store id>`. */
  readonly target: string;
  /** The parsed request body. */
  readonly body: unknown;
  /** Places the order and writes its own side effects (activity); runs only for the call that claims the key. */
  readonly place: () => Promise<PlacedOrder>;
}

/** What {@link placeOnce} reads and writes through. */
export interface IdempotencyPorts {
  readonly requests: DashboardOrderRequestStore;
  readonly orders: ActionOrderReader;
  readonly signals: OrderFlowSignals;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` with every object's keys sorted, so the same body hashes the same whatever order its keys came in. */
const sortedKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, sortedKeys(value[key])]),
  );
};

/** The same for the same `target` and `body`, whatever order the body's keys came in. */
export const bodyHashOf = (target: string, body: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify([target, sortedKeys(body)]))
    .digest('hex');

/**
 * Places a dashboard order once per business and key (D4300), in the caller's transaction: the key is claimed before
 * anything is placed, so a retry or a double click waits for the first call and answers its order, within the
 * caller's reach, without placing again or repeating `place`'s side effects.
 *
 * @throws {IdempotencyClaimUnfinishedError} when the key is claimed but records no order.
 * @throws {IdempotencyKeyReusedError} when the key placed an order for another body or target.
 * @throws {OrderNotFoundError} when the key's order is outside the caller's reach.
 */
export function placeOnce(
  ports: IdempotencyPorts,
  caller: ActionCaller,
  placement: IdempotentPlacement,
): Promise<NewOrder> {
  let replayed = false;
  return observeCall(
    () =>
      ports.signals.traced(
        ORDER_OPS_SPANS.placement,
        () =>
          claimAndPlace(ports, caller, placement, () => {
            replayed = true;
          }),
        { source: placement.source },
      ),
    (ended, seconds) => {
      ports.signals.placementEnded(placement.source, ended, seconds);
    },
    () => (replayed ? OUTCOME_REPLAY : OUTCOME_OK),
  );
}

/** Claims the key and places, or answers the key's earlier order and calls `onReplay`. */
async function claimAndPlace(
  ports: IdempotencyPorts,
  caller: ActionCaller,
  placement: IdempotentPlacement,
  onReplay: () => void,
): Promise<NewOrder> {
  const bodyHash = bodyHashOf(placement.target, placement.body);
  if (await ports.requests.claim(caller.scope, placement.key, bodyHash)) {
    const { id, orderNumber } = await placement.place();
    await ports.requests.fill(caller.scope, placement.key, id);
    return { id, orderNumber, status: apiStatusOf('Pending') };
  }
  const claimed = await ports.requests.find(caller.scope, placement.key);
  if (claimed?.codOrderId == null) throw new IdempotencyClaimUnfinishedError();
  if (claimed.bodyHash !== bodyHash) throw new IdempotencyKeyReusedError();
  const order = await callerOrderOf(ports.orders, caller, claimed.codOrderId);
  onReplay();
  if (order.orderNumber === null) throw new Error('A dashboard order has no number');
  return { id: order.id, orderNumber: order.orderNumber, status: apiStatusOf(order.status) };
}
