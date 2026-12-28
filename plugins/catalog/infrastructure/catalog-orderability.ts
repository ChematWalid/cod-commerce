import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { PRODUCT_SETTINGS_REPOSITORY, SALE_STATES } from '../application/tokens';
import { type CoreId, parseCoreId, toCoreId } from '../domain/core-id';
import { asOperationContext } from '../domain/ports/operation-context';
import type { ProductSettingsRepositoryPort } from '../domain/ports/product-settings-repository.port';
import type { SaleStatesPort } from '../domain/ports/sale-states.port';
import { DEFAULT_PRODUCT_SETTINGS } from '../domain/product-settings';
import { isVariantSoldOut } from '../domain/sold-out';
import type { StoreScope } from '../domain/store-scope';
import { CatalogStoreContexts } from './store-context';
import { VendureProductFactsQuery } from './vendure-product-facts.query';

/** Which of a store's live variants a buyer may not order now: sold out, in a product that takes no orders when out. */
@Injectable()
export class CatalogOrderability {
  constructor(
    private readonly contexts: CatalogStoreContexts,
    private readonly variants: VendureProductFactsQuery,
    @Inject(SALE_STATES) private readonly saleStates: SaleStatesPort,
    @Inject(PRODUCT_SETTINGS_REPOSITORY) private readonly settings: ProductSettingsRepositoryPort,
  ) {}

  async notOrderable(ctx: RequestContext, scope: StoreScope, variantIds: readonly string[]): Promise<string[]> {
    await this.contexts.assertScope(ctx, scope);
    const rows = await this.variants.stockVariants(
      ctx,
      variantIds.map(parseCoreId).filter((id) => id !== undefined),
    );
    const stopped = await this.stoppedWhenOut(ctx, scope, [
      ...new Set(rows.map(({ productId }) => toCoreId(productId))),
    ]);
    const states = await this.saleStates.of(asOperationContext(ctx), scope, stopped);
    return rows.flatMap(({ variantId, productId }) => {
      const state = states.get(toCoreId(productId));
      return state !== undefined && isVariantSoldOut(state, variantId) ? [variantId] : [];
    });
  }

  private async stoppedWhenOut(
    ctx: RequestContext,
    scope: StoreScope,
    productIds: readonly CoreId[],
  ): Promise<CoreId[]> {
    const stopped: CoreId[] = [];
    for (const productId of productIds) {
      const settings = await this.settings.findByProduct(asOperationContext(ctx), scope, productId);
      if (!(settings ?? DEFAULT_PRODUCT_SETTINGS).allowOutOfStockOrders) stopped.push(productId);
    }
    return stopped;
  }
}
