import { manualDiscountInputSchema, manualDiscountRemoveInputSchema, type OrderTotals } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { type ManualDiscountAdded, ManualDiscountService } from '../../application/discounts/manual-discount.service';
import { observeCall } from '../../application/signals/observe';
import { ManualDiscountNotFoundError } from '../../domain/edit/errors';
import { OrderNotFoundError } from '../../domain/errors';
import { ORDER_OPS_SIGNALS, type OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf, parseInput } from '../request-body';

/**
 * One path per manual discount handler for both API surfaces (D4303): parse with the shared schema, then run the use
 * case as the caller limited to the stores holding `orders.discount`, in one tenant transaction. An order outside
 * those stores is not found, and so is a discount id that is not that order's.
 */
@Injectable()
export class OrderDiscounts {
  constructor(
    private readonly discounts: ManualDiscountService,
    private readonly stores: ActionStores,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: OrderFlowSignals,
  ) {}

  add(ctx: RequestContext, id: unknown, body: unknown): Promise<ManualDiscountAdded> {
    return this.observed('add', () => {
      const orderId = idOf(id, () => new OrderNotFoundError());
      const input = parseInput(manualDiscountInputSchema, body);
      return this.stores.run(ctx, P.discount, (caller) => this.discounts.add(caller, orderId, input));
    });
  }

  /** `query` carries the order total the agent saw (`expectedTotal`). */
  remove(ctx: RequestContext, id: unknown, discountId: unknown, query: unknown): Promise<OrderTotals> {
    return this.observed('remove', () => {
      const orderId = idOf(id, () => new OrderNotFoundError());
      const discount = idOf(discountId, () => new ManualDiscountNotFoundError());
      const { expectedTotal } = parseInput(manualDiscountRemoveInputSchema, query);
      return this.stores.run(ctx, P.discount, (caller) =>
        this.discounts.remove(caller, orderId, discount, expectedTotal),
      );
    });
  }

  /** Records the call once its transaction settles, so a commit that fails is never counted `ok`. */
  private observed<T>(op: 'add' | 'remove', work: () => Promise<T>): Promise<T> {
    return observeCall(work, (ended) => {
      this.signals.discountEnded(op, ended);
    });
  }
}
