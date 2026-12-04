import type { TenantScope } from '@cod/shared';
import { OrderNotFoundError } from '../domain/errors';
import type { ActionOrder, ActionOrderReader } from '../domain/ports/order-actions.port';

/**
 * Who acts: the business scope and the stores they may act on (the action's permission and `orders.view`, D4117); on
 * the `assigned` stores (no `orders.view-all`) only the orders assigned to `administratorId`.
 */
export interface ActionCaller {
  readonly scope: TenantScope;
  readonly storeIds: readonly string[];
  readonly assigned?: { readonly storeIds: readonly string[]; readonly administratorId: string };
}

/**
 * The order `id` within the caller's reach, as the order list draws it (D3446).
 *
 * @throws {OrderNotFoundError} for another's, an unknown, or an unassigned order on an assigned-only store.
 */
export async function callerOrderOf(
  orders: ActionOrderReader,
  { scope, storeIds, assigned }: ActionCaller,
  id: string,
): Promise<ActionOrder> {
  const order = await orders.find(scope, storeIds, id);
  if (order === null) throw new OrderNotFoundError();
  if (assigned === undefined || !assigned.storeIds.includes(order.storeId)) return order;
  if (order.assigneeId !== assigned.administratorId) throw new OrderNotFoundError();
  return order;
}
