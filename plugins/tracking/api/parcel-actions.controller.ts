import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  idSchema,
  type ParcelActionBatch,
  parcelActionBodySchema,
  type ParcelActionKind,
  TRACKING_ERROR_CODES as C,
  TRACKING_ROUTES as R,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ParcelActionViewsService } from '../application/parcel-action-views.service';
import { StartParcelActionsService } from '../application/start-parcel-actions.service';
import { TrackingRefusalError } from '../domain/errors';
import { TrackingRestErrorFilter } from './error-mapping';
import { TRACKING_PERMISSIONS as P } from './permissions';

/**
 * What members ask of carriers for up to 100 orders at once: `{batchId, results}`, each order `open` until its carrier
 * answers. The guard asks the permission on the active store; each order needs it on its own (D5216), and one out of
 * reach reads as not found.
 */
@Controller()
@RequireJson()
@UseFilters(TrackingRestErrorFilter)
export class ParcelActionsController {
  constructor(
    private readonly actions: StartParcelActionsService<RequestContext>,
    private readonly views: ParcelActionViewsService<RequestContext>,
  ) {}

  /** Takes the parcels back before they leave; an order is Confirmed again once its carrier agrees. */
  @Post(R.undispatch)
  @HttpCode(HttpStatus.ACCEPTED)
  @requirePermission(P.dispatch)
  undispatch(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<ParcelActionBatch> {
    return this.start(ctx, 'undispatch', body);
  }

  /** Tells the carriers that the waiting parcels are ready to be collected. */
  @Post(R.validate)
  @HttpCode(HttpStatus.ACCEPTED)
  @requirePermission(P.dispatch)
  validate(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<ParcelActionBatch> {
    return this.start(ctx, 'validate', body);
  }

  /** Asks the carriers where the parcels are now. */
  @Post(R.refresh)
  @HttpCode(HttpStatus.ACCEPTED)
  @requirePermission(P.view)
  refresh(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<ParcelActionBatch> {
    return this.start(ctx, 'refresh', body);
  }

  /** Where a batch stands, for its requester only. `orders.view`, which all three requests need. */
  @Get(R.actions)
  @requirePermission(P.orders)
  batch(@Ctx() ctx: RequestContext, @Param('batchId') batchId: string): Promise<ParcelActionBatch> {
    if (!idSchema.safeParse(batchId).success) throw new TrackingRefusalError(C.BATCH_NOT_FOUND);
    return this.views.batch(ctx, batchId);
  }

  private start(ctx: RequestContext, kind: ParcelActionKind, body: unknown): Promise<ParcelActionBatch> {
    const parsed = parcelActionBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(C.INVALID_INPUT);
    return this.actions.start(ctx, kind, parsed.data.ids);
  }
}
