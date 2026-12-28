import {
  asCatalogOperationContext,
  CatalogReadService,
  CatalogStockVariants,
  PackOptionsReader,
  toCoreId,
  type VisibleProduct,
} from '@cod/plugin-catalog';
import type { StorefrontPack } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { PACK_PRODUCT_TYPE } from '../domain/constants';
import type { OperationContext } from '../domain/ports/operation-context';
import { toRequestContext } from './request-scope';
import { storefrontPackOf } from './storefront-pack-of';
import type { PacksByVariant } from './storefront-product-of';
import { TenancyStorefrontStore } from './tenancy-storefront-store.adapter';

@Injectable()
export class StorefrontPacksReader {
  constructor(
    private readonly stores: TenancyStorefrontStore,
    private readonly catalog: CatalogReadService,
    private readonly options: PackOptionsReader,
    private readonly variants: CatalogStockVariants,
  ) {}

  async of(ctx: OperationContext, product: VisibleProduct): Promise<PacksByVariant> {
    if (product.type !== PACK_PRODUCT_TYPE) return new Map();
    const request = toRequestContext(ctx);
    const { scope } = this.stores.storeOf(ctx);
    const variantIds = product.variants.map(({ id }) => id);
    const packs = await this.options.of(request, scope, variantIds);
    const productIds = [...packs.values()].flat().map(({ productId }) => toCoreId(productId));
    const packed = await this.catalog.packedProducts(asCatalogOperationContext(request), productIds);
    const products = new Map(packed.map((each) => [String(each.id), each]));
    return new Map([...packs].map(([variantId, positions]) => [variantId, storefrontPackOf(positions, products)]));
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
