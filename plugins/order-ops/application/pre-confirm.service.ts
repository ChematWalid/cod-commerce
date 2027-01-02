import { isLegalTransition } from '@cod/shared';
import { OrderNotPendingError } from '../domain/errors';
import type { ActionOrderReader, PreConfirmPort } from '../domain/ports/order-actions.port';
import type { PreConfirmOutcome } from '../domain/pre-confirm';
import { type ActionCaller, callerOrderOf } from './action-caller';

/** What the pre-confirm look-ahead reads through. */
export interface PreConfirmPorts {
  readonly orders: ActionOrderReader;
  readonly preConfirm: PreConfirmPort;
}

export type PreConfirmView = PreConfirmOutcome;

/**
 * Runs the pre-confirm checks on an order within the caller's reach without confirming it (D4105), so the agent sees
 * the warnings before acting.
 *
 * The look-ahead runs in the caller's tenant transaction like the confirm (D4122): a check must not take a lock it
 * would hold for the request (a `pessimistic_write` on stock rows), since the dashboard may call this as often as it
 * opens the dialog. A check that needs a lock takes it only when confirming.
 */
export class PreConfirmService {
  constructor(private readonly ports: PreConfirmPorts) {}

  /**
   * @throws {OrderNotFoundError} for an order out of the caller's reach.
   * @throws {OrderNotPendingError} for an order a confirm cannot reach (neither pending nor scheduled), checking nothing.
   */
  async check(caller: ActionCaller, id: string): Promise<PreConfirmView> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    if (!isLegalTransition(order.status, 'Confirmed')) throw new OrderNotPendingError();
    return this.ports.preConfirm.run(caller.scope, order);
  }
}
