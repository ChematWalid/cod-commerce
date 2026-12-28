import { CatalogProductFactsReader, CatalogSellPastStock, CatalogStockVariants } from '@cod/plugin-catalog';
import { PackContentsReader } from '@cod/plugin-catalog-packs';
import { CATALOG_ERROR_CODES, DomainError, type StoreId, type TenantScope, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type PackedProduct, StockItemNotFoundError } from '../domain/errors';
import type { StockCaller, StockProducts, StockVariant } from '../domain/ports/stock-desk.port';
import { contextOf } from './scope-context';

const storeScopeOf = ({ scope, storeId }: StockCaller): TenantScope & { readonly storeId: StoreId } => ({
  businessId: scope.businessId,
  storeId: toStoreId(storeId),
});

@Injectable()
export class CatalogStockProducts implements StockProducts {
  constructor(
    private readonly variants: CatalogStockVariants,
    private readonly selling: CatalogSellPastStock,
    private readonly facts: CatalogProductFactsReader,
    private readonly packs: PackContentsReader,
  ) {}

  async variantsOf(caller: StockCaller, variantIds: readonly string[]): Promise<ReadonlyMap<string, StockVariant>> {
    const rows = await this.variants.of(contextOf(caller.scope), storeScopeOf(caller), variantIds);
    return new Map(
      [...rows].map(([variantId, { productType, productId, name, sku }]) => [
        variantId,
        { variantId, productId, name, sku, isPack: productType === 'pack' },
      ]),
    );
  }

  async productsInPack(caller: StockCaller, packProductId: string): Promise<readonly PackedProduct[]> {
    const [ctx, scope] = [contextOf(caller.scope), storeScopeOf(caller)];
    const productIds = await this.packs.productIdsIn(ctx, scope, packProductId);
    const products = await this.facts.factsOf(ctx, scope, productIds);
    return products.map(({ productId, title }) => ({ productId, name: title }));
  }

  async lockToCount(caller: StockCaller, productId: string): Promise<void> {
    try {
      await this.selling.apply(contextOf(caller.scope), storeScopeOf(caller), productId);
    } catch (error: unknown) {
      const isGone = error instanceof DomainError && error.code === CATALOG_ERROR_CODES.PRODUCT_NOT_FOUND;
      throw isGone ? new StockItemNotFoundError() : error;
    }
  }
}
