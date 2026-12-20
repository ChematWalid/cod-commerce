import { RateLimitedFilter } from '@cod/plugin-rate-limit';
import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderExportView } from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { OrderExports } from './order-exports';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** The orders export over REST (ADR 0017), staff only. */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter, RateLimitedFilter)
export class OrderExportController {
  constructor(private readonly exports: OrderExports) {}

  /**
   * `{storeId, scope, template, format, query?}`: one store's orders as the list's query finds them (`all`) or its one
   * page (`page`), answered `done` with a presigned download, or `queued` above 500 orders (D4209). 403
   * `order-ops.list-store-refused` without `orders.view-all` on that store; 422 `order-ops.export-too-many-rows`
   * above the most rows an export writes; 429 past the business's hourly export budget (`Retry-After`).
   */
  @Post('export')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.view)
  start(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<OrderExportView> {
    return this.exports.start(ctx, body);
  }

  /** An export of a store where the caller sees every order; 404 `order-ops.export-not-found` for any other id. */
  @Get('exports/:id')
  @requirePermission(P.view)
  status(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderExportView> {
    return this.exports.status(ctx, id);
  }
}
