import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  bulkProcessBodySchema,
  type BulkProcessResult,
  processReturnBodySchema,
  RETURN_ERROR_CODES as C,
  RETURN_ROUTES as R,
} from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { BulkProcessService } from '../application/bulk-process.service';
import { type ProcessedReturnView, ProcessReturnService } from '../application/process-return.service';
import { ReturnRefusalError } from '../domain/errors';
import { ReturnsRestErrorFilter } from './error-mapping';
import { RETURNS_PERMISSIONS as P } from './permissions';
import { idOf } from './return-id';

/**
 * Processing returns (D5301, D5305). The guard asks `orders.returns.process` on the active store; each return needs it
 * and `orders.view` on its order's store, and one out of reach reads as not found. `id` is always a return's.
 */
@Controller()
@RequireJson()
@UseFilters(ReturnsRestErrorFilter)
export class ReturnsController {
  constructor(
    private readonly returns: ProcessReturnService<RequestContext>,
    private readonly bulk: BulkProcessService<RequestContext>,
  ) {}

  /** `{products: [{variantId, totalQuantity, damageQuantity, productId?}], notes?}`: what arrived, once per return. */
  @Post(R.process)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.process)
  process(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<ProcessedReturnView> {
    const returnId = idOf(id);
    const parsed = processReturnBodySchema.safeParse(body);
    if (!parsed.success) throw new ReturnRefusalError(C.INVALID_INPUT);
    return this.returns.process(ctx, returnId, parsed.data);
  }

  /** `{ids, outcome}`: everything these returns expect arrived and goes one way; answers one result per id. */
  @Post(R.bulk)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.process)
  processAll(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<{ results: BulkProcessResult[] }> {
    const parsed = bulkProcessBodySchema.safeParse(body);
    if (!parsed.success) throw new ReturnRefusalError(C.INVALID_INPUT);
    return this.bulk.process(ctx, parsed.data.ids, parsed.data.outcome);
  }
}
