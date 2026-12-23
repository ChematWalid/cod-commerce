import { RateLimitedError, RateLimitedFilter, RateLimiter } from '@cod/plugin-rate-limit';
import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { tenantOf } from '@cod/plugin-tenancy';
import {
  idSchema,
  type LabelJobView,
  parcelActionBodySchema,
  TRACKING_ERROR_CODES as C,
  TRACKING_ROUTES as R,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { PrintLabelsService } from '../application/print-labels.service';
import { TrackingRefusalError } from '../domain/errors';
import { TrackingRestErrorFilter } from './error-mapping';
import { TRACKING_PERMISSIONS as P } from './permissions';

/** The business's hourly budget of label PDFs. */
const LABELS_POLICY = 'parcel-labels-business';

/** The parcels' labels as one PDF a worker makes (D5217); each order needs the permission on its own store (D5216). */
@Controller()
@RequireJson()
@UseFilters(TrackingRestErrorFilter, RateLimitedFilter)
export class LabelsController {
  constructor(
    private readonly labels: PrintLabelsService<RequestContext>,
    private readonly limiter: RateLimiter,
  ) {}

  /** `{ids}`, up to 100 dispatched orders, a page each in that order: a `queued` job to poll. 429 past the budget. */
  @Post(R.labels)
  @HttpCode(HttpStatus.ACCEPTED)
  @requirePermission(P.print)
  async print(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<LabelJobView> {
    const parsed = parcelActionBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(C.INVALID_INPUT);
    const spent = await this.limiter.consume(LABELS_POLICY, tenantOf(ctx).businessId);
    if (!spent.allowed) throw new RateLimitedError(spent.retryAfterSeconds);
    return this.labels.start(ctx, parsed.data.ids);
  }

  /** Where a PDF stands, for its requester only, with a private download link once `done`. */
  @Get(R.labelJob)
  @requirePermission(P.print)
  status(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<LabelJobView> {
    if (!idSchema.safeParse(id).success) throw new TrackingRefusalError(C.BATCH_NOT_FOUND);
    return this.labels.status(ctx, id);
  }
}
