import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import {
  fillOrderCostsBodySchema,
  IDEMPOTENCY_KEY_HEADER,
  INVENTORY_ROUTES as R,
  type MissingCostsPage,
  missingCostsQuerySchema,
} from '@cod/shared';
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { FillOrderCostsService } from '../application/fill-order-costs.service';
import { MissingCostsListService } from '../application/missing-costs-list.service';
import { InventoryRestErrorFilter } from './error-mapping';
import { parsed } from './parsed-body';
import { INVENTORY_KEYS as K } from './permissions';
import { StockDesk } from './stock-desk';
import { StockReaches } from './stock-reaches';
import { stockRequestOf } from './stock-request';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class OrderCostsController {
  constructor(
    private readonly desk: StockDesk,
    private readonly reaches: StockReaches,
    private readonly missing: MissingCostsListService,
    private readonly filling: FillOrderCostsService,
  ) {}

  @Get(R.missingOrderCosts)
  @requirePermission(K.viewPrices)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<MissingCostsPage> {
    const { storeIds: named, ...window } = parsed(missingCostsQuerySchema, query);
    const { storeIds } = await this.reaches.listing(ctx, named, K.viewPrices);
    return this.missing.page(new RequestTenantScope(ctx, tenantOf(ctx).businessId), storeIds, window);
  }

  @Post(R.fillOrderCosts)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.editPrices)
  fill(
    @Ctx() ctx: RequestContext,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<void> {
    this.desk.assertHolds(ctx, K.viewPrices);
    const costs = parsed(fillOrderCostsBodySchema, body);
    const request = stockRequestOf(key, 'fill-order-costs', costs);
    return this.desk.run(ctx, (caller) => this.filling.fill(caller, costs, request));
  }
}
