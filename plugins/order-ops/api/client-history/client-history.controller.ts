import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { ClientHistory } from '@cod/shared';
import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { ClientHistories } from './client-histories';

/**
 * A buyer's history over REST (ADR 0017, D4305). `orders.view` covers `orders.customers.view` too: every order handler
 * needs `orders.view` on the order's store (D4117), so a caller with the buyer permission alone reaches no order.
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class ClientHistoryController {
  constructor(private readonly histories: ClientHistories) {}

  /**
   * `ClientHistory` of `?orderId`'s buyer, counted by the order's own phone across the business's stores; `latest` only
   * the orders the caller may list. Another business's or an unreachable order is 404; a `?phone` other than the
   * order's, or a masked order, 403.
   */
  @Get('client-history')
  @requirePermission(P.view)
  history(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ClientHistory> {
    return this.histories.historyOf(ctx, query);
  }
}
