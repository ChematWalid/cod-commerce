import {
  type CatalogOperationContext,
  type CatalogStoreScope,
  STOCK_GUARD_REGISTRAR,
  type StockGuard,
  type StockGuardRegistrar,
} from '@cod/plugin-catalog';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type UnitsInTheWay, vendurePermissionName } from '@cod/shared';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { Permission, RequestContext } from '@vendure/core';
import { CountStockService } from '../application/count-stock.service';
import { StockGuardService } from '../application/stock-guard.service';
import { SEE_STOCK_KEY } from '../domain/constants';
import { StockActors } from '../domain/ports/stock-actors.port';
import type { StoreScope } from '../domain/ports/stock-desk.port';

const requestOf = (ctx: CatalogOperationContext): RequestContext => ctx as unknown as RequestContext;
const storeIn = (ctx: CatalogOperationContext, { businessId, storeId }: CatalogStoreScope): StoreScope => ({
  scope: new RequestTenantScope(requestOf(ctx), businessId),
  storeId,
});
const SEE_STOCK = vendurePermissionName(SEE_STOCK_KEY) as unknown as Permission;

const seesUnitsIn = (ctx: CatalogOperationContext): boolean => requestOf(ctx).userHasPermissions([SEE_STOCK]);

@Injectable()
export class CatalogStockGuard implements StockGuard, OnApplicationBootstrap {
  constructor(
    @Inject(STOCK_GUARD_REGISTRAR) private readonly registrar: StockGuardRegistrar,
    private readonly stock: StockGuardService,
    private readonly counting: CountStockService,
    private readonly actors: StockActors,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  unitsInTheWay(
    ctx: CatalogOperationContext,
    store: CatalogStoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnitsInTheWay[]>> {
    return this.stock.unitsInTheWay(storeIn(ctx, store), variantIds, seesUnitsIn(ctx));
  }

  unitsOf(
    ctx: CatalogOperationContext,
    store: CatalogStoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnitsInTheWay[]>> {
    return this.stock.unitsOf(storeIn(ctx, store), variantIds, seesUnitsIn(ctx));
  }

  keptUnderNewOptions(ctx: CatalogOperationContext, store: CatalogStoreScope, variantIds: readonly string[]): void {
    this.stock.keptUnderNewOptions(storeIn(ctx, store), variantIds);
  }

  async countNew(ctx: CatalogOperationContext, store: CatalogStoreScope, variantIds: readonly string[]): Promise<void> {
    const { scope, storeId } = storeIn(ctx, store);
    await this.counting.countNew({ scope, storeId, actorId: await this.actors.idIn(scope) }, variantIds);
  }
}
