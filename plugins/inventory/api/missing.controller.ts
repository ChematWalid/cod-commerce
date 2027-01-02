import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import {
  IDEMPOTENCY_KEY_HEADER,
  idSchema,
  INVENTORY_ROUTES as R,
  type MissingUnitsPage,
  missingUnitsQuerySchema,
  type OpenMissingView,
  settleMissingBodySchema,
} from '@cod/shared';
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { MissingListService } from '../application/missing-list.service';
import { SettleMissingService } from '../application/settle-missing.service';
import { MissingUnitsNotFoundError } from '../domain/errors';
import { InventoryRestErrorFilter } from './error-mapping';
import { parsed } from './parsed-body';
import { INVENTORY_KEYS as K } from './permissions';
import { StockDesk } from './stock-desk';
import { StockReaches } from './stock-reaches';
import { stockRequestOf } from './stock-request';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class MissingController {
  constructor(
    private readonly desk: StockDesk,
    private readonly reaches: StockReaches,
    private readonly missing: MissingListService,
    private readonly settling: SettleMissingService,
  ) {}

  @Get(R.missing)
  @requirePermission(K.viewMissing)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<MissingUnitsPage> {
    const { storeIds, after, before, limit, ...asked } = parsed(missingUnitsQuerySchema, query);
    const reach = await this.reaches.past(ctx, storeIds, { view: K.viewMissing, change: K.settleMissing });
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    return this.missing.page(scope, reach, asked, { after, before, limit });
  }

  @Post(R.settleMissing)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.settleMissing)
  async settle(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<OpenMissingView> {
    this.desk.assertHolds(ctx, K.viewMissing);
    if (!idSchema.safeParse(id).success) throw new MissingUnitsNotFoundError();
    const settlement = parsed(settleMissingBodySchema, body);
    this.desk.assertMaySet(ctx, [settlement]);
    const request = stockRequestOf(key, `settle-missing:${id}`, settlement);
    const keys = [K.viewMissing, K.settleMissing, ...(settlement.locationId === undefined ? [] : [K.viewLocations])];
    const storeId = await this.reaches.changedStore(ctx, settlement.storeId, keys);
    const left = await this.desk.run(ctx, (caller) =>
      this.settling.settle({ ...caller, storeId }, id, settlement, request),
    );
    return { id, missing: left.missingQty, writtenOff: left.writtenOffQty };
  }
}
