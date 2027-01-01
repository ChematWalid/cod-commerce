import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type CarrierTrackingStatus,
  correctParcelEndBodySchema,
  labelStatusBodySchema,
  lostParcelBodySchema,
  parcelStatusBodySchema,
  TRACKING_ERROR_CODES,
  TRACKING_ROUTES as R,
  type TrackingDetail,
  type TrackingListPage,
  type TrackingViewCount,
} from '@cod/shared';
import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { LabelStatusService } from '../application/label-status.service';
import { ParcelStatusService } from '../application/parcel-status.service';
import { TrackingListService } from '../application/tracking-list.service';
import { TrackingRefusalError } from '../domain/errors';
import { TrackingRestErrorFilter } from './error-mapping';
import { TRACKING_PERMISSIONS as P } from './permissions';
import { TrackingQueries } from './tracking-queries';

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
    private readonly labels: LabelStatusService<RequestContext>,
    private readonly queries: TrackingQueries,
  ) {}

  /** A keyset page, newest dispatch first; the query string is the dashboard's URL state. */
  @Get(R.list)
  @requirePermission(P.view)
  async page(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<TrackingListPage> {
    const { orders, tracking } = await this.queries.read(ctx, query);
    return this.tracking.page(ctx, orders, tracking);
  }

  /** `[{view, count, capped}]`; declared before `:id`, so `counts` is never an order. */
  @Get(R.counts)
  @requirePermission(P.view)
  async counts(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<TrackingViewCount[]> {
    const { orders, tracking } = await this.queries.read(ctx, query);
    return this.tracking.counts(ctx, orders, tracking);
  }

  /** One parcel's drawer; `id` is the order's public id. */
  @Get(R.parcel)
  @requirePermission(P.view)
  detail(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<TrackingDetail> {
    return this.tracking.detail(ctx, id);
  }

  /** `{ids, statusId}`: the business's own label on dispatched parcels; a null status clears it. */
  @Put(R.labelStatus)
  @requirePermission(P.update)
  label(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<{ updated: number }> {
    const parsed = labelStatusBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    return this.labels.set(ctx, parsed.data.ids, parsed.data.statusId);
  }

  /** A stage short of the final two, for a carrier that reports none. */
  @Patch(R.parcel)
  @requirePermission(P.update)
  async update(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<TrackingDetail> {
    const parsed = parcelStatusBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    return this.moved(ctx, id, parsed.data.trackingStatus);
  }

  /**
   * The courier handed it over and holds the money: the order is Delivered and paid, for good. Also for an order left
   * Confirmed by a fulfilment marked by hand once its parcel is delivered (#636).
   */
  @Post(R.deliver)
  @requirePermission(P.deliver)
  async deliver(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<TrackingDetail> {
    await this.statuses.deliver(ctx, id);
    return this.tracking.detail(ctx, id);
  }

  /** The parcel came back: the order is Returned and its units are on the shelf again. */
  @Post(R.return)
  @requirePermission(P.update)
  return(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<TrackingDetail> {
    return this.moved(ctx, id, 'returned');
  }

  @Post(R.lost)
  @requirePermission(P.markLost)
  async lost(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<TrackingDetail> {
    const parsed = lostParcelBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    await this.statuses.markLost(ctx, id, parsed.data);
    return this.tracking.detail(ctx, id);
  }

  @Post(R.correctEnd)
  @requirePermission(P.correctEnd)
  async correctEnd(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<TrackingDetail> {
    const parsed = correctParcelEndBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    await this.statuses.correctEnd(ctx, id, parsed.data);
    return this.tracking.detail(ctx, id);
  }

  private async moved(ctx: RequestContext, id: string, status: CarrierTrackingStatus): Promise<TrackingDetail> {
    await this.statuses.set(ctx, id, status, 'update');
    return this.tracking.detail(ctx, id);
  }
}
