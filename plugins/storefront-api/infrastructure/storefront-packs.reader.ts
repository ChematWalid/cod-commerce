import {
  asCatalogOperationContext,
  CatalogReadService,
  CatalogStockVariants,
  PACK_PRODUCT_TYPE,
  PackChoicesService,
  toCoreId,
  type VisibleProduct,
} from '@cod/plugin-catalog';
import type { StorefrontPack } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { OperationContext } from '../domain/ports/operation-context';
import { toRequestContext } from './request-scope';
import type { PacksByVariant } from './storefront-product-of';
import { TenancyStorefrontStore } from './tenancy-storefront-store.adapter';

@Injectable()
export class StorefrontPacksReader {
  constructor(
    private readonly stores: TenancyStorefrontStore,
    private readonly catalog: CatalogReadService,
    private readonly packs: PackChoicesService,
    private readonly variants: CatalogStockVariants,
  ) {}

  async of(ctx: OperationContext, product: VisibleProduct): Promise<PacksByVariant> {
    if (product.type !== PACK_PRODUCT_TYPE) return new Map();
    const { scope } = this.stores.storeOf(ctx);
    const variantIds = product.variants.map(({ id }) => id);
    return this.packs.ofVariants(asCatalogOperationContext(toRequestContext(ctx)), scope, variantIds);
  }

  async ofVariant(ctx: OperationContext, variantId: string): Promise<StorefrontPack | undefined> {
    const request = toRequestContext(ctx);
    const { scope } = this.stores.storeOf(ctx);
    const variant = (await this.variants.of(request, scope, [variantId])).get(variantId);
    if (variant?.productType !== PACK_PRODUCT_TYPE) return undefined;
    const context = asCatalogOperationContext(request);
    const product = await this.catalog.findById(context, toCoreId(variant.productId), 'productPage');
    if (!product?.variants.some(({ id }) => id === variantId)) return undefined;
    return (await this.of(ctx, product)).get(variantId);
  }
}
