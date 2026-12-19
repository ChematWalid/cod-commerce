import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import type { NamedTabCount, OrderListAnswer } from '../application/order-list.service';
import { withOrderOpsErrors } from './error-mapping';
import { OrderList } from './order-list';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** The merchant orders list on the Admin API; the same handlers as the REST routes. */
@Resolver()
export class OrderListResolver {
  constructor(private readonly list: OrderList) {}

  /** A keyset page of the caller's orders (orders.view). */
  @Query()
  @requirePermission(P.view)
  codOrderList(@Ctx() ctx: RequestContext, @Args('query') query: unknown): Promise<OrderListAnswer> {
    return withOrderOpsErrors(() => this.list.page(ctx, query));
  }

  /** Every tab's count (orders.view). */
  @Query()
  @requirePermission(P.view)
  codOrderCounts(@Ctx() ctx: RequestContext, @Args('query') query: unknown): Promise<NamedTabCount[]> {
    return withOrderOpsErrors(() => this.list.counts(ctx, query));
  }
}
