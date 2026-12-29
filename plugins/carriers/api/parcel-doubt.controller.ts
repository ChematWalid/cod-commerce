import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type ParcelDoubtView,
  DISPATCH_ROUTES as R,
  type SettledDoubtView,
  settleDoubtRequestSchema,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { SettleDoubtService } from '../application/settle-doubt.service';
import { CarriersRestErrorFilter } from './error-mapping';
import { CARRIERS_PERMISSIONS as P } from './permissions';
import { parseBody } from './request-body';

@Controller()
@RequireJson()
@UseFilters(CarriersRestErrorFilter)
export class ParcelDoubtController {
  constructor(private readonly doubts: SettleDoubtService<RequestContext>) {}

  @Get(R.doubts)
  @requirePermission(P.settleDoubt)
  list(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<readonly ParcelDoubtView[]> {
    return this.doubts.doubts(ctx, id);
  }

  @Post(R.settleDoubt)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.settleDoubt)
  settle(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<SettledDoubtView> {
    return this.doubts.settle(ctx, id, parseBody(settleDoubtRequestSchema, body));
  }
}
