import type { OrderPlace } from './ports/dispatch-orders.port';
import type { DispatchCaller } from './ports/order-carrier.port';

/** Whether `caller` may act on an order there: on an assigned-only store, only on their own (D4117). */
export const reachesOrder = (
  { storeIds, assigned }: DispatchCaller,
  { storeId, assigneeId }: Pick<OrderPlace, 'storeId' | 'assigneeId'>,
): boolean =>
  storeIds.includes(storeId) &&
  (assigned?.storeIds.includes(storeId) !== true || assigneeId === assigned.administratorId);
