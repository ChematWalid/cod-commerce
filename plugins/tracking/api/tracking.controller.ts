import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { TRACKING_ROUTES as R, type TrackingDetail, type TrackingListPage, type TrackingViewCount } from '@cod/shared';
import { Controller, Get, Param, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { TrackingListService } from '../application/tracking-list.service';
import { TrackingRestErrorFilter } from './error-mapping';
import { TRACKING_PERMISSIONS as P } from './permissions';
import { trackingQueryOf } from './tracking-query';

/**
 * The tracking page over REST (ADR 0017). The guard asks `tracking.view` on the active store; each row needs it on its
 * own store and, without `tracking.view-all`, to be assigned to the caller.
 */
@Controller()
@RequireJson()
@UseFilters(TrackingRestErrorFilter)
export class TrackingController {
  constructor(private readonly tracking: TrackingListService<RequestContext>) {}

  /** A keyset page, newest dispatch first; the query string is the dashboard's URL state. */
  @Get(R.list)
  @requirePermission(P.view)
  async page(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<TrackingListPage> {
    const { orders, tracking } = trackingQueryOf(query);
    return this.tracking.page(ctx, orders, tracking);
  }

  /** `[{view, count, capped}]`; declared before `:id`, so `counts` is never an order. */
  @Get(R.counts)
  @requirePermission(P.view)
  async counts(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<TrackingViewCount[]> {
    const { orders, tracking } = trackingQueryOf(query);
    return this.tracking.counts(ctx, orders, tracking);
  }

  /** One parcel's drawer; `id` is the order's public id. */
  @Get(R.parcel)
  @requirePermission(P.view)
  detail(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<TrackingDetail> {
    return this.tracking.detail(ctx, id);
  }
}
