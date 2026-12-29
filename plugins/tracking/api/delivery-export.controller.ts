import { RateLimitedFilter } from '@cod/plugin-rate-limit';
import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type OrderExportView,
  TRACKING_ERROR_CODES,
  TRACKING_ROUTES as R,
  trackingExportBodySchema,
} from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Inject, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { TrackingRefusalError } from '../domain/errors';
import { DELIVERY_EXPORTS, type DeliveryExports } from '../domain/ports/delivery-exports.port';
import { TrackingRestErrorFilter } from './error-mapping';
import { TRACKING_PERMISSIONS as P } from './permissions';
import { TrackingQueries } from './tracking-queries';

/** The deliveries export (D5205) over order-ops' export job; it is read back with `GET /orders/exports/:id`. */
@Controller()
@RequireJson()
@UseFilters(TrackingRestErrorFilter, RateLimitedFilter)
export class DeliveryExportController {
  constructor(
    @Inject(DELIVERY_EXPORTS) private readonly exports: DeliveryExports<RequestContext>,
    private readonly queries: TrackingQueries,
  ) {}

  @Post(R.export)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.viewAll)
  async start(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<OrderExportView> {
    const parsed = trackingExportBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    const { query, ...order } = parsed.data;
    const { orders, tracking } = await this.queries.read(ctx, query);
    return this.exports.start(ctx, { ...order, query: orders, tracking });
  }
}
