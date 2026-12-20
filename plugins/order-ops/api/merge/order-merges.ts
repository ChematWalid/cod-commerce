import type { MergeDuplicatesResult } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { ACTION_REACH, type ActionReachPort } from '../../application/action-caller';
import { mergeCallerOf, OrderMergeService } from '../../application/merge/order-merge.service';
import { observeCall } from '../../application/signals/observe';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { ORDER_OPS_SIGNALS, type OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { ORDER_OPS_SPANS } from '../../domain/signals/constants';
import { OrderEditRefusedError } from '../../domain/edit/errors';
import { OrderNotFoundError } from '../../domain/errors';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf } from '../request-body';

/** Postgres codes of a lock conflict that rolled the merge back: deadlock, lock not available, serialization failure. */
const RETRYABLE_SQLSTATES: ReadonlySet<string> = new Set(['40P01', '55P03', '40001']);

const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? (Reflect.get(value, key) as unknown) : undefined;

/** A driver error Postgres raised for a lock conflict, read by shape: the api layer holds no TypeORM import. */
const isLockConflict = (error: unknown): boolean => {
  const code = fieldOf(fieldOf(error, 'driverError'), 'code');
  return typeof code === 'string' && RETRYABLE_SQLSTATES.has(code);
};

/**
 * The merge handler's one path (D4807): `orders.cancel` reach is read first (403 when no store holds it), then the
 * merge runs in one tenant transaction as the caller on the stores holding both `orders.edit` and `orders.cancel`.
 */
@Injectable()
export class OrderMerges {
  constructor(
    private readonly merges: OrderMergeService,
    private readonly stores: ActionStores,
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: OrderFlowSignals,
  ) {}

  /** @throws ForbiddenError without `orders.cancel` on any store. A lock conflict answers the retryable move conflict. */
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
    try {
      return await this.stores.run(ctx, P.edit, (caller) => this.merges.merge(mergeCallerOf(caller, cancel), orderId));
    } catch (error: unknown) {
      // The whole merge rolled back; asking again succeeds once the other transaction committed (D4809).
      if (isLockConflict(error)) throw new OrderEditRefusedError(C.MOVE_CONFLICT);
      throw error;
    }
  }
}
