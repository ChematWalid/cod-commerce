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
import { StockGuardService } from '../application/stock-guard.service';
import { SEE_STOCK_KEY } from '../domain/constants';

const requestOf = (ctx: CatalogOperationContext): RequestContext => ctx as unknown as RequestContext;
const SEE_STOCK = vendurePermissionName(SEE_STOCK_KEY) as unknown as Permission;

@Injectable()
export class CatalogStockGuard implements StockGuard, OnApplicationBootstrap {
  constructor(
    @Inject(STOCK_GUARD_REGISTRAR) private readonly registrar: StockGuardRegistrar,
    private readonly stock: StockGuardService,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  unitsInTheWay(
    ctx: CatalogOperationContext,
    { businessId, storeId }: CatalogStoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly UnitsInTheWay[]>> {
    const request = requestOf(ctx);
    const store = { scope: new RequestTenantScope(request, businessId), storeId };
    return this.stock.unitsInTheWay(store, variantIds, request.userHasPermissions([SEE_STOCK]));
  }
}
