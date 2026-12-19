import { requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderDetail } from '@cod/shared';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { withOrderOpsErrors } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { OrderDetails } from './order-details';

/** The order detail on the Admin API; the same handler as the REST route. */
@Resolver()
export class OrderDetailResolver {
  constructor(private readonly details: OrderDetails) {}

  /** The order page's shell (orders.view). */
  @Query()
  @requirePermission(P.view)
  codOrderDetail(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderDetail> {
    return withOrderOpsErrors(() => this.details.detailOf(ctx, id));
  }
}
