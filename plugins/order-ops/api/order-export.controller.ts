import { requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderExportView } from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { OrderExports } from './order-exports';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** The orders export over REST (ADR 0017), staff only. */
@Controller('orders')
@UseFilters(OrderOpsRestErrorFilter)
export class OrderExportController {
  constructor(private readonly exports: OrderExports) {}

  /**
   * `{storeId, scope, template, format, query?}`: one store's orders as the list's query finds them (`all`) or its one
   * page (`page`), answered with a presigned download (D4209). 403 `order-ops.list-store-refused` without
   * `orders.view-all` on that store; 422 `order-ops.export-too-many-rows` above the most rows an export writes.
   */
  @Post('export')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.view)
  start(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<OrderExportView> {
    return this.exports.start(ctx, body);
  }
}
