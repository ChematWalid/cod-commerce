import { Inject, Injectable } from '@nestjs/common';
import { type ProductVariant, ProductVariantService, type RequestContext } from '@vendure/core';
import { PRODUCT_CATALOG, PRODUCT_SETTINGS_REPOSITORY } from '../application/tokens';
import { SELLS_PAST_STOCK_THRESHOLD, STOPS_AT_STOCK_THRESHOLD } from '../domain/constants';
import { type CoreId, parseCoreId } from '../domain/core-id';
import { ProductNotFoundError } from '../domain/errors';
import { asOperationContext, type OperationContext } from '../domain/ports/operation-context';
import type { ProductCatalogPort } from '../domain/ports/product-catalog.port';
import type { ProductSettingsRepositoryPort } from '../domain/ports/product-settings-repository.port';
import type { SellPastStockPort } from '../domain/ports/sell-past-stock.port';
import { DEFAULT_PRODUCT_SETTINGS } from '../domain/product-settings';
import type { StoreScope } from '../domain/store-scope';
import { toRequestContext } from './request-scope';
import { CatalogStoreContexts } from './store-context';

/** Tells Vendure whether a product's variants sell past their stock, holding the product's lock until the transaction ends. */
@Injectable()
export class CatalogSellPastStock implements SellPastStockPort {
  constructor(
    private readonly contexts: CatalogStoreContexts,
    @Inject(PRODUCT_CATALOG) private readonly products: Pick<ProductCatalogPort, 'lockForUpdate' | 'findOne'>,
    @Inject(PRODUCT_SETTINGS_REPOSITORY)
    private readonly settings: Pick<ProductSettingsRepositoryPort, 'findByProduct'>,
    private readonly variants: ProductVariantService,
  ) {}

  async apply(ctx: RequestContext, scope: StoreScope, productId: string): Promise<void> {
    await this.contexts.assertScope(ctx, scope);
    const id = parseCoreId(productId);
    const operation = asOperationContext(ctx);
    if (id === undefined || !(await this.products.lockForUpdate(operation, id))) throw new ProductNotFoundError();
    await this.follow(operation, scope, id);
  }

  async follow(operation: OperationContext, scope: StoreScope, id: CoreId): Promise<void> {
    const ctx = toRequestContext(operation);
    const settings = (await this.settings.findByProduct(operation, scope, id)) ?? DEFAULT_PRODUCT_SETTINGS;
    const threshold = settings.allowOutOfStockOrders ? SELLS_PAST_STOCK_THRESHOLD : STOPS_AT_STOCK_THRESHOLD;
    const record = await this.products.findOne(operation, id);
    const variantIds = record?.variants.map((variant) => variant.id) ?? [];
    const outdated = (await this.variants.findByIds(ctx, variantIds)).filter((variant) => !obeys(variant, threshold));
    if (outdated.length === 0) return;
    await this.variants.update(
      ctx,
      outdated.map((variant) => ({
        id: variant.id,
        outOfStockThreshold: threshold,
        useGlobalOutOfStockThreshold: false,
      })),
    );
  }
}

const obeys = (variant: ProductVariant, threshold: number): boolean =>
  !variant.useGlobalOutOfStockThreshold && variant.outOfStockThreshold === threshold;
