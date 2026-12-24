import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type DispatchAgentView,
  type DispatchBatchResult,
  type DispatchOrderView,
  dispatchOrdersRequestSchema,
  type DispatchPreflightResult,
  dispatchRequestSchema,
  type DispatchStartResult,
  type OrderParcelView,
  DISPATCH_ROUTES as R,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { DispatchService } from '../application/dispatch.service';
import { DispatchViewsService } from '../application/dispatch-views.service';
import { CarriersRestErrorFilter } from './error-mapping';
import { CARRIERS_PERMISSIONS as P } from './permissions';
import { parseBody } from './request-body';

/**
 * Handing confirmed orders to a carrier, over REST (ADR 0017). The guard asks `orders.dispatch` on the active store;
 * each order needs it on its own store, and to be one the caller may list, else it is reported or answered as not
 * found, like another business's.
 */
@Controller()
@RequireJson()
@UseFilters(CarriersRestErrorFilter)
export class DispatchController {
  constructor(
    private readonly dispatches: DispatchService<RequestContext>,
    private readonly views: DispatchViewsService<RequestContext>,
  ) {}

  /** The orders a dispatch would refuse now, and why; it writes nothing and asks no carrier. */
  @Post(R.preflight)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.dispatch)
  preflight(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<DispatchPreflightResult> {
    return this.dispatches.preflight(ctx, parseBody(dispatchRequestSchema, body));
  }

  /**
   * Starts a dispatch of up to 100 orders, through `agentId` or each order's own carrier, and answers before any carrier
   * is asked: poll the batch for the results. 404 for an `agentId` that is not the business's.
   */
  @Post(R.dispatch)
  @HttpCode(HttpStatus.ACCEPTED)
  @requirePermission(P.dispatch)
  start(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<DispatchStartResult> {
    return this.dispatches.start(ctx, parseBody(dispatchRequestSchema, body));
  }

  /** What the dialog shows of the orders asked about; one the caller cannot reach is left out. It writes nothing. */
  @Post(R.orders)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.dispatch)
  orders(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<readonly DispatchOrderView[]> {
    return this.views.orders(ctx, parseBody(dispatchOrdersRequestSchema, body).ids);
  }

  /** The accounts to choose from; declared before `:batchId`, so `agents` is never a batch. */
  @Get(R.agents)
  @requirePermission(P.dispatch)
  agents(@Ctx() ctx: RequestContext): Promise<readonly DispatchAgentView[]> {
    return this.views.agents(ctx);
  }

  /** The results of a batch the caller made; `pending` empties as they come. 404 for anyone else. */
  @Get(R.batch)
  @requirePermission(P.dispatch)
  batch(@Ctx() ctx: RequestContext, @Param('batchId') batchId: string): Promise<DispatchBatchResult> {
    return this.views.batch(ctx, batchId);
  }

  /** The order's newest parcel, or null before its first dispatch. */
  @Get(R.parcel)
  @requirePermission(P.dispatch)
  parcel(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderParcelView> {
    return this.views.parcel(ctx, id);
  }
}
