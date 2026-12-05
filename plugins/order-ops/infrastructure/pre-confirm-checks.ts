import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger, type RequestContext } from '@vendure/core';
import type { ActionOrder, PreConfirmPort } from '../domain/ports/order-actions.port';
import { ORDER_OPS_SIGNALS, type OrderMoveSignals } from '../domain/ports/order-signals.port';
import { type PreConfirmCheck, type PreConfirmOutcome, runPreConfirmChecks } from '../domain/pre-confirm';
import { OrderStoreChannels } from './order-store-channels';

const LOG_CONTEXT = 'OrderOpsPreConfirm';

/**
 * The injection token of the pre-confirm registrar (D4105). Another plugin's module injects it and registers its
 * checks in `onModuleInit`; it never imports order-ops' internals. Nest has no multi-providers, so the registrar
 * collects them.
 */
export const PRE_CONFIRM_CHECKS = Symbol('PRE_CONFIRM_CHECKS');

/**
 * A check run before an order is confirmed: `ctx` is on the order's store channel, in the confirm's transaction;
 * `order` carries its lines. It also runs for the `pre-confirm` look-ahead, so it takes no row lock (D4122). A `block`
 * reason and a `warn` message are i18n catalogue ids (e.g. `stock.out`), never free text: clients translate them, and
 * the confirm refusal's message names the reason as given.
 */
export type OrderPreConfirmCheck = PreConfirmCheck<RequestContext, TenantScope, ActionOrder>;

/** What another plugin sees behind {@link PRE_CONFIRM_CHECKS}. */
export interface PreConfirmCheckRegistrar {
  /** @throws Error when a check of that id is already registered. */
  register(check: OrderPreConfirmCheck): void;
}

/**
 * The registered pre-confirm checks, run once per confirm (D4105). No check lets the confirm through as before; a
 * check that throws blocks, and is logged with the order's public id, the check id and the error's class name and code
 * (never its message, which may quote buyer data).
 */
@Injectable()
export class PreConfirmChecks implements PreConfirmPort, PreConfirmCheckRegistrar {
  private readonly checks: OrderPreConfirmCheck[] = [];

  constructor(
    private readonly stores: OrderStoreChannels,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: Pick<OrderMoveSignals, 'preConfirmed'>,
  ) {}

  register(check: OrderPreConfirmCheck): void {
    if (this.checks.some((held) => held.id === check.id))
      throw new Error(`Pre-confirm check ${check.id} is registered twice`);
    this.checks.push(check);
  }

  async run(scope: TenantScope, order: ActionOrder): Promise<PreConfirmOutcome> {
    if (this.checks.length === 0) return { warnings: [] };
    const ctx = await this.stores.onStore(scope, order.storeId);
    const outcome = await runPreConfirmChecks(this.checks, { ctx, scope, order }, (checkId, result) => {
      this.signals.preConfirmed(checkId, result);
    });
    const failure = outcome.blocked?.failure;
    if (failure !== undefined) {
      const fields = {
        event: 'order_ops.pre_confirm.failed',
        checkId: outcome.blocked?.checkId,
        orderId: order.id,
        failure,
      };
      Logger.warn(JSON.stringify(fields), LOG_CONTEXT);
    }
    return outcome;
  }
}
