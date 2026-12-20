import { requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderTotals } from '@cod/shared';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import type { ManualDiscountAdded } from '../../application/discounts/manual-discount.service';
import { withOrderOpsErrors } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { OrderDiscounts } from './order-discounts';

/** An order's manual discounts on the Admin API; the same handlers as the REST routes. */
@Resolver()
export class OrderDiscountsResolver {
  constructor(private readonly discounts: OrderDiscounts) {}

  /** Takes `input.amount` off the order before dispatch (orders.discount). */
  @Mutation()
  @requirePermission(P.discount)
  addCodOrderDiscount(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
  ): Promise<ManualDiscountAdded> {
    return withOrderOpsErrors(() => this.discounts.add(ctx, id, input));
  }

  /** Gives the order's discount `discountId` back before dispatch, while its total is `expectedTotal` (orders.discount). */
  @Mutation()
  @requirePermission(P.discount)
  removeCodOrderDiscount(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('discountId') discountId: unknown,
    @Args('expectedTotal') expectedTotal: unknown,
  ): Promise<OrderTotals> {
    return withOrderOpsErrors(() => this.discounts.remove(ctx, id, discountId, { expectedTotal }));
  }
}
