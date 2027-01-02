import {
  CATALOG_FACTS_MAX_IDS,
  CatalogProductCommands,
  CatalogProductFactsReader,
  CatalogSellPastStock,
  CatalogStockVariants,
  type SkuMatch,
} from '@cod/plugin-catalog';
import { PackContentsReader } from '@cod/plugin-catalog-packs';
import { CATALOG_ERROR_CODES, DomainError, type StoreId, type TenantScope, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { PackedProduct } from '../domain/errors';
import type { PackagedProducts } from '../domain/ports/packaging.port';
import type {
  KeptVariant,
  SkuHolder,
  StockCaller,
  StockProducts,
  StockVariant,
  StoreScope,
} from '../domain/ports/stock-desk.port';
import { contextOf } from './scope-context';

const storeScopeOf = ({ scope, storeId }: StoreScope): TenantScope & { readonly storeId: StoreId } => ({
  businessId: scope.businessId,
  storeId: toStoreId(storeId),
});

function holderOf(match: SkuMatch): SkuHolder {
  if (match.kind === 'none') return { kind: 'none' };
  if (match.kind === 'ambiguous' || match.variantId === null) return { kind: 'several' };
  return { kind: 'one', variantId: String(match.variantId) };
}

type VariantRows = Awaited<ReturnType<CatalogStockVariants['withRemoved']>>;

const keptVariantsAmong = (rows: VariantRows): ReadonlyMap<string, KeptVariant> =>
  new Map(
    [...rows].map(([variantId, { productType, ...row }]) => [variantId, { ...row, isPack: productType === 'pack' }]),
  );

@Injectable()
export class CatalogStockProducts implements StockProducts, PackagedProducts {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly variants: CatalogStockVariants,
    private readonly selling: CatalogSellPastStock,
    private readonly facts: CatalogProductFactsReader,
    private readonly packs: PackContentsReader,
    private readonly products: CatalogProductCommands,
  ) {}

  async variantsOf(caller: StockCaller, variantIds: readonly string[]): Promise<ReadonlyMap<string, StockVariant>> {
    return keptVariantsAmong(await this.variants.of(contextOf(caller.scope), storeScopeOf(caller), variantIds));
  }

  async keptVariantsOf(caller: StockCaller, variantIds: readonly string[]): Promise<ReadonlyMap<string, KeptVariant>> {
    const rows = await this.variants.withRemoved(contextOf(caller.scope), storeScopeOf(caller), variantIds);
    return keptVariantsAmong(rows);
  }

  async ofSkus(caller: StockCaller, skus: readonly string[]): Promise<ReadonlyMap<string, SkuHolder>> {
    const matches = await this.products.findBySkus(contextOf(caller.scope), storeScopeOf(caller), skus);
    return new Map([...matches].map(([sku, match]) => [sku, holderOf(match)]));
  }

  async productsInPack(caller: StockCaller, packProductId: string): Promise<readonly PackedProduct[]> {
    const [ctx, scope] = [contextOf(caller.scope), storeScopeOf(caller)];
    const productIds = await this.packs.productIdsIn(ctx, scope, packProductId);
    const products = await this.facts.factsOf(ctx, scope, productIds);
    return products.map(({ productId, title }) => ({ productId, name: title }));
  }

  async areOfStore(store: StoreScope, productIds: readonly string[]): Promise<boolean> {
    for (let from = 0; from < productIds.length; from += CATALOG_FACTS_MAX_IDS) {
      const asked = productIds.slice(from, from + CATALOG_FACTS_MAX_IDS);
      const found = await this.facts.factsOf(contextOf(store.scope), storeScopeOf(store), asked);
      if (found.length < asked.length) return false;
    }
    return true;
  }

  async lockIfThere(caller: StockCaller, productId: string): Promise<void> {
    try {
      await this.selling.apply(contextOf(caller.scope), storeScopeOf(caller), productId);
    } catch (error: unknown) {
      const isGone = error instanceof DomainError && error.code === CATALOG_ERROR_CODES.PRODUCT_NOT_FOUND;
      if (!isGone) throw error;
    }
  }
}
