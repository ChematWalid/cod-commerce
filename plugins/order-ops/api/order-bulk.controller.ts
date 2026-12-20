import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { BulkStatusResult } from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { OrderBulkActions } from './order-bulk-actions';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** The bulk order actions over REST (ADR 0017). */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderBulkController {
  constructor(private readonly bulk: OrderBulkActions) {}

  /**
   * `{ids, status, cancelReasonId?, note?}` as `PATCH /orders/:id` per order: answers `[{id, ok, code?}]` in request
   * order, a foreign or unreachable id `order-ops.order-not-found` for that id only (D4210). The guard asks
   * `orders.view`; each order's routed permission is checked on its own store; 400 for more than 100 ids.
   */
  @Post('bulk')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.view)
  setStatus(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<BulkStatusResult[]> {
    return this.bulk.setStatus(ctx, body);
  }
}
