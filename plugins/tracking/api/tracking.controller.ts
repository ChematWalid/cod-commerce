import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  parcelStatusBodySchema,
  TRACKING_ERROR_CODES,
  TRACKING_ROUTES as R,
  type TrackingDetail,
  type TrackingListPage,
  type TrackingStatus,
  type TrackingViewCount,
} from '@cod/shared';
import { Body, Controller, Get, Param, Patch, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ParcelStatusService } from '../application/parcel-status.service';
import { TrackingListService } from '../application/tracking-list.service';
import { TrackingRefusalError } from '../domain/errors';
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
  constructor(
    private readonly tracking: TrackingListService<RequestContext>,
    private readonly statuses: ParcelStatusService<RequestContext>,
  ) {}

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

  /** A stage short of the final two, for a carrier that reports none. */
  @Patch(R.parcel)
  @requirePermission(P.update)
  async update(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<TrackingDetail> {
    const parsed = parcelStatusBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    return this.moved(ctx, id, parsed.data.trackingStatus, 'update');
  }

  /** The courier handed it over and holds the money: the order is Delivered and paid, for good. */
  @Post(R.deliver)
  @requirePermission(P.deliver)
  deliver(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<TrackingDetail> {
    return this.moved(ctx, id, 'delivered', 'deliver');
  }

  /** The parcel came back: the order is Returned and its units are on the shelf again. */
  @Post(R.return)
  @requirePermission(P.update)
  return(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<TrackingDetail> {
    return this.moved(ctx, id, 'returned', 'update');
  }

  private async moved(
    ctx: RequestContext,
    id: string,
    status: TrackingStatus,
    needs: 'update' | 'deliver',
  ): Promise<TrackingDetail> {
    await this.statuses.set(ctx, id, status, needs);
    return this.tracking.detail(ctx, id);
  }
}
