import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import {
  BUSINESS_TIME_ZONE,
  dayRangeIn,
  INVENTORY_ROUTES as R,
  stockHistoryQuerySchema,
  type StockHistoryPage,
  type StockListPage,
  stockListQuerySchema,
  stockSummaryQuerySchema,
  type StockSummaryView,
  type TenantScope,
} from '@cod/shared';
import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { StockHistoryService } from '../application/stock-history.service';
import { StockListService } from '../application/stock-list.service';
import { StockSummaryService } from '../application/stock-summary.service';
import { InventoryRestErrorFilter } from './error-mapping';
import { parsed } from './parsed-body';
import { INVENTORY_KEYS as K } from './permissions';
import { StockReaches } from './stock-reaches';

const scopeOf = (ctx: RequestContext): TenantScope => new RequestTenantScope(ctx, tenantOf(ctx).businessId);

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class StockReadsController {
  constructor(
    private readonly reaches: StockReaches,
    private readonly stock: StockListService,
    private readonly summaries: StockSummaryService,
    private readonly movements: StockHistoryService,
  ) {}

  @Get(R.list)
  @requirePermission(K.view)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<StockListPage> {
    const { storeIds, ...asked } = parsed(stockListQuerySchema, query);
    return this.stock.page(scopeOf(ctx), await this.reaches.listing(ctx, storeIds), asked);
  }

  @Get(R.summary)
  @requirePermission(K.view)
  async summary(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<StockSummaryView> {
    const { storeIds } = parsed(stockSummaryQuerySchema, query);
    return this.summaries.of(scopeOf(ctx), await this.reaches.counting(ctx, storeIds));
  }

  @Get(R.history)
  @requirePermission(K.view)
  async history(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<StockHistoryPage> {
    const { storeIds, after, before, limit, from, to, ...asked } = parsed(stockHistoryQuerySchema, query);
    const filter = { ...asked, ...dayRangeIn(from, to, BUSINESS_TIME_ZONE) };
    const window = { after, before, limit };
    const reach =
      asked.locationId === undefined
        ? await this.reaches.listing(ctx, storeIds)
        : await this.reaches.locating(ctx, storeIds);
    return this.movements.page(scopeOf(ctx), reach, filter, window);
  }
}
