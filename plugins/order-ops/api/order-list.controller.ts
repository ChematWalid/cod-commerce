import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { NamedTabCount, OrderListAnswer } from '../application/order-list.service';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { OrderList } from './order-list';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/**
 * The merchant orders list over REST (ADR 0017), staff only; the query string is the dashboard's URL state (D4214).
 * Registered first among order-ops' controllers so `/orders/counts` is never read as an order id.
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderListController {
  constructor(private readonly list: OrderList) {}

  /** A keyset page, newest first, with `pageInfo` and, for an unfiltered tab, its `totalCount` (D4201). */
  @Get()
  @requirePermission(P.view)
  page(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<OrderListAnswer> {
    return this.list.page(ctx, query);
  }

  /** `[{tab, count, capped}]` for every tab, within the query's stores and excluded statuses (D4202). */
  @Get('counts')
  @requirePermission(P.view)
  counts(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<NamedTabCount[]> {
    return this.list.counts(ctx, query);
  }
}
