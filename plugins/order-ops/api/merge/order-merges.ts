import type { MergeDuplicatesResult } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { ACTION_REACH, type ActionReachPort } from '../../application/action-caller';
import { mergeCallerOf, OrderMergeService } from '../../application/merge/order-merge.service';
import { observeCall } from '../../application/signals/observe';
import { ORDER_OPS_SIGNALS, type OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { ORDER_OPS_SPANS } from '../../domain/signals/constants';
import { OrderNotFoundError } from '../../domain/errors';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf } from '../request-body';

/**
 * The merge handler's one path (D4807): `orders.cancel` reach is read first (403 when no store holds it), then the
 * merge runs in one tenant transaction as the caller on the stores holding both `orders.items.edit` and `orders.cancel`.
 */
@Injectable()
export class OrderMerges {
  constructor(
    private readonly merges: OrderMergeService,
    private readonly stores: ActionStores,
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: OrderFlowSignals,
  ) {}

  /** @throws ForbiddenError without `orders.cancel` on any store. A lock conflict answers as {@link ActionStores.run}. */
  merge(ctx: RequestContext, id: unknown): Promise<MergeDuplicatesResult> {
    // Counted once the transaction settles, so a commit that fails is never `ok`.
    return observeCall(
      () => this.signals.traced(ORDER_OPS_SPANS.merge, () => this.mergeOf(ctx, id)),
      (ended) => {
        this.signals.mergeEnded(ended);
      },
    );
  }

  private async mergeOf(ctx: RequestContext, id: unknown): Promise<MergeDuplicatesResult> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const cancel = await this.reach.reachOf(ctx, P.cancel);
    if (cancel === undefined) throw new ForbiddenError();
    return this.stores.run(ctx, P.itemsEdit, (caller) => this.merges.merge(mergeCallerOf(caller, cancel), orderId));
  }
}
