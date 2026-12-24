import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { type ReturnRow, RETURN_ROUTES as R, type ReturnsPage, type ReturnViewCount } from '@cod/shared';
import { Controller, Get, Param, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ReturnsListService } from '../application/returns-list.service';
import { ReturnsRestErrorFilter } from './error-mapping';
import { RETURNS_PERMISSIONS as P } from './permissions';
import { idOf } from './return-id';
import { listQueryOf, scanCodeOf } from './returns-query';

/**
 * The returns page's reads. The guard asks `orders.returns.view` on the active store; each return needs it on its
 * order's store and, without `orders.view-all`, the order to be assigned to the caller (D5305).
 */
@Controller()
@RequireJson()
@UseFilters(ReturnsRestErrorFilter)
export class ReturnsListController {
  constructor(private readonly returns: ReturnsListService<RequestContext>) {}

  /** A keyset page of open and processed returns; the query string is the dashboard's URL state. */
  @Get(R.list)
  @requirePermission(P.view)
  async page(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ReturnsPage> {
    const { search, window } = listQueryOf(query);
    return this.returns.page(ctx, search, window);
  }

  /** `[{view, count, capped}]` within the other filters; declared before `:id`, so `counts` is never a return. */
  @Get(R.counts)
  @requirePermission(P.view)
  async counts(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ReturnViewCount[]> {
    return this.returns.counts(ctx, listQueryOf(query).search);
  }

  /** `?code=`: the open returns a scanned tracking or order number names, at most five. */
  @Get(R.scan)
  @requirePermission(P.view)
  async scan(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<{ items: ReturnRow[] }> {
    return this.returns.scan(ctx, scanCodeOf(query));
  }

  /** One open or processed return; `id` is the return's. */
  @Get(R.one)
  @requirePermission(P.view)
  async one(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<ReturnRow> {
    return this.returns.one(ctx, idOf(id));
  }
}
