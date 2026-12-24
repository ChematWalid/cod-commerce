import { RETURN_ERROR_CODES } from '@cod/shared';
import { ReturnRefusalError } from '../domain/errors';
import type { ReturnCaller, ReturnedOrder, ReturnedOrders } from '../domain/ports/returned-orders.port';

/**
 * Order `id` within the caller's reach, on assigned-only stores only their own (D4117). With `lock` it stays locked until
 * the transaction ends. `names` as {@link ReturnedOrders.find}.
 *
 * @throws {ReturnRefusalError} `NOT_FOUND` for any other order.
 */
export async function reachedOrder(
  orders: Pick<ReturnedOrders<never>, 'find'>,
  { scope, storeIds, assigned }: ReturnCaller,
  id: string,
  options: { readonly lock: boolean; readonly names?: boolean },
): Promise<ReturnedOrder> {
  const order = await orders.find(scope, storeIds, id, options);
  const isOthers =
    order !== null &&
    assigned?.storeIds.includes(order.storeId) === true &&
    order.assigneeId !== assigned.administratorId;
  if (order === null || isOthers) throw new ReturnRefusalError(RETURN_ERROR_CODES.NOT_FOUND);
  return order;
}
