import type { ActionOrderReader, PreConfirmPort } from '../domain/ports/order-actions.port';
import type { PreConfirmWarning } from '../domain/pre-confirm';
import { type ActionCaller, callerOrderOf } from './action-caller';

/** What the pre-confirm look-ahead reads through. */
export interface PreConfirmPorts {
  readonly orders: ActionOrderReader;
  readonly preConfirm: PreConfirmPort;
}

/** What a confirm would meet now (D4105): the warnings, and the check that would refuse it, if any. */
export interface PreConfirmView {
  readonly warnings: readonly PreConfirmWarning[];
  readonly blocked?: { readonly checkId: string; readonly reason: string };
}

/**
 * Runs the pre-confirm checks on an order within the caller's reach without confirming it (D4105), so the agent sees
 * the warnings before acting. A failed check's error message stays in the log, never in the answer.
 */
export class PreConfirmService {
  constructor(private readonly ports: PreConfirmPorts) {}

  async check(caller: ActionCaller, id: string): Promise<PreConfirmView> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const { warnings, blocked } = await this.ports.preConfirm.run(caller.scope, order);
    if (blocked === undefined) return { warnings };
    return { warnings, blocked: { checkId: blocked.checkId, reason: blocked.reason } };
  }
}
