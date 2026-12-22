import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { type LabelFile, parcelActionBodySchema, TRACKING_ERROR_CODES, TRACKING_ROUTES as R } from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { PrintLabelsService } from '../application/print-labels.service';
import { TrackingRefusalError } from '../domain/errors';
import { TrackingRestErrorFilter } from './error-mapping';
import { TRACKING_PERMISSIONS as P } from './permissions';

/** The parcels' labels as one PDF; each order needs the permission on its own store (D5216). */
@Controller()
@RequireJson()
@UseFilters(TrackingRestErrorFilter)
export class LabelsController {
  constructor(private readonly labels: PrintLabelsService<RequestContext>) {}

  /** `{ids}`, up to 100 dispatched orders, a page each in that order: `{url, expiresAt}` of a private download. */
  @Post(R.labels)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.print)
  print(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<LabelFile> {
    const parsed = parcelActionBodySchema.safeParse(body);
    if (!parsed.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    return this.labels.print(ctx, parsed.data.ids);
  }
}
