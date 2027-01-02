import { AsyncLocalStorage } from 'node:async_hooks';
import { type OrderOpsAction, SYSTEM_ACTION } from '../../domain/order-moves';

/** An action bound to the one order it moves (the Vendure order id). */
export interface BoundOrderOpsAction extends OrderOpsAction {
  readonly orderId: string;
}

// Vendure copies the RequestContext inside `withTransaction`, so the action cannot ride on the context object itself.
const moves = new AsyncLocalStorage<{ readonly action: BoundOrderOpsAction; refusal?: string }>();

/**
 * Runs `work` (a use case's `OrderService.transitionToState` call) with `action` visible to the order-ops process
 * hook: who acts, and the cancel, callback time or custom status the move records. Only a move of `action.orderId`
 * reads it: an event subscriber or nested move of another order inside `work` stays the platform's. Nested calls see
 * the innermost action; the action ends with `work`.
 *
 * @example withOrderOpsAction({ orderId, actorKind: 'staff', actorId: 7, cancel }, () => orders.transitionToState(ctx, orderId, 'Cancelled'))
 */
export function withOrderOpsAction<T>(action: BoundOrderOpsAction, work: () => Promise<T>): Promise<T> {
  return moves.run({ action }, work);
}

/** The action of the running move of `orderId`: the one a use case set for that order, else {@link SYSTEM_ACTION}. */
export function currentOrderOpsAction(orderId: string): OrderOpsAction {
  const action = moves.getStore()?.action;
  return action?.orderId === orderId ? action : SYSTEM_ACTION;
}

export function noteMoveRefusal(orderId: string, code: string): void {
  const move = moves.getStore();
  if (move?.action.orderId === orderId) move.refusal = code;
}

export const currentMoveRefusal = (): string | undefined => moves.getStore()?.refusal;
