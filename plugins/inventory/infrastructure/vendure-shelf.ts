import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { GlobalFlag } from '@vendure/common/lib/generated-types';
import {
  ProductVariant,
  type RequestContext,
  StockLevelService,
  StockLocationService,
  TransactionalConnection,
} from '@vendure/core';
import type { Shelf, ShelfVariant } from '../domain/ports/movement-recorder.port';

@Injectable()
export class VendureShelf implements Shelf {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly levels: StockLevelService,
    private readonly locations: StockLocationService,
  ) {}

  async variantOf(scope: TenantScope, variantId: string): Promise<ShelfVariant | null> {
    const variant = await this.connection.getRepository(contextOf(scope), ProductVariant).findOne({
      where: { id: variantId },
      select: { id: true, productId: true, trackInventory: true },
      loadEagerRelations: false,
    });
    if (variant === null) return null;
    return { productId: String(variant.productId), isCounted: variant.trackInventory === GlobalFlag.TRUE };
  }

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
