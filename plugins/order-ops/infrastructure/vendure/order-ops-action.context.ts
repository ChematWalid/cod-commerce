import { AsyncLocalStorage } from 'node:async_hooks';
import { type OrderOpsAction, SYSTEM_ACTION } from '../../domain/order-moves';

// Vendure copies the RequestContext inside `withTransaction`, so the action cannot ride on the context object itself.
const actions = new AsyncLocalStorage<OrderOpsAction>();

/**
 * Runs `work` (a use case's `OrderService.transitionToState` call) with `action` visible to the order-ops process
 * hook: who acts, and the cancel, callback time or custom status the move records. Nested calls see the innermost
 * action; the action ends with `work`.
 *
 * @example withOrderOpsAction({ actorKind: 'staff', actorId: 7, cancel }, () => orders.transitionToState(ctx, id, 'Cancelled'))
 */
export function withOrderOpsAction<T>(action: OrderOpsAction, work: () => Promise<T>): Promise<T> {
  return actions.run(action, work);
}

/** The action of the running transition: the one a use case set, else the platform's ({@link SYSTEM_ACTION}). */
export const currentOrderOpsAction = (): OrderOpsAction => actions.getStore() ?? SYSTEM_ACTION;
