import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type RequestContext, StockLevelService, StockLocationService } from '@vendure/core';
import type { Shelf } from '../domain/ports/movement-recorder.port';

@Injectable()
export class VendureShelf implements Shelf {
  constructor(
    private readonly levels: StockLevelService,
    private readonly locations: StockLocationService,
  ) {}

  async change(scope: TenantScope, variantId: string, change: number): Promise<void> {
    const ctx = contextOf(scope);
    const { id: locationId } = await this.locations.defaultStockLocation(ctx);
    await this.levels.updateStockOnHandForLocation(ctx, variantId, locationId, change);
  }
}

function contextOf(scope: TenantScope): RequestContext {
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new Error('An inventory scope carries no request context');
  return ctx;
}
