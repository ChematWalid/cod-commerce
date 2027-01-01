import type { PermissionKey, TenantScope } from '@cod/shared';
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

export type ActionReach = Omit<ActionCaller, 'scope'>;

export function joinedReachOf(reaches: readonly (ActionReach | undefined)[]): ActionReach | undefined {
  const held = reaches.filter((reach) => reach !== undefined);
  if (held.length === 0) return undefined;
  const assigned = held.flatMap((reach) => reach.assigned ?? []);
  const [first] = assigned;
  return {
    storeIds: [...new Set(held.flatMap((reach) => reach.storeIds))],
    ...(first && {
      assigned: { ...first, storeIds: [...new Set(assigned.flatMap((reach) => reach.storeIds))] },
    }),
  };
}

/** Injection token of the {@link ActionReachPort} adapter. */
export const ACTION_REACH: unique symbol = Symbol('OrderOpsActionReach');

/** Where an order action may reach: the order list's reach (D3446) narrowed to the stores holding the permission (D4117). */
export interface ActionReachPort<Ctx> {
  /** The caller's stores and assignment for `permission`; undefined when no store holds it and `orders.view`. */
  reachOf(ctx: Ctx, permission: PermissionKey): Promise<ActionReach | undefined>;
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
