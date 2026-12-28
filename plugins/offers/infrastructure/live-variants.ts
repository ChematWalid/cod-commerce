import { Injectable } from '@nestjs/common';
import { ProductService, type ProductVariant, ProductVariantService } from '@vendure/core';
import { parseCoreId } from '../domain/core-id';
import type { LiveVariantsPort } from '../domain/ports/live-variants.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { toRequestContext } from './request-scope';

const isLive = (variant: ProductVariant): boolean => variant.enabled && variant.deletedAt === null;

/** The one rule for a variant the store of `ctx`'s channel can send: live, enabled, and so is its product. */
@Injectable()
export class VendureLiveVariants implements LiveVariantsPort {
  constructor(
    private readonly variants: ProductVariantService,
    private readonly products: ProductService,
  ) {}

  async liveIdsAmong(ctx: OperationContext, variantIds: readonly string[]): Promise<ReadonlySet<string>> {
    const live = await this.among(ctx, variantIds);
    return new Set(live.map((variant) => String(variant.id)));
  }

  async among(ctx: OperationContext, variantIds: readonly string[]): Promise<readonly ProductVariant[]> {
    const ids = [...new Set(variantIds.flatMap((variantId) => parseCoreId(variantId) ?? []))];
    if (ids.length === 0) return [];
    const variants = (await this.variants.findByIds(toRequestContext(ctx), ids)).filter(isLive);
    const productIds = await this.enabledProductIds(ctx, variants);
    return variants.filter((variant) => productIds.has(String(variant.productId)));
  }

  private async enabledProductIds(
    ctx: OperationContext,
    variants: readonly ProductVariant[],
  ): Promise<ReadonlySet<string>> {
    const productIds = [...new Set(variants.map((variant) => String(variant.productId)))];
    if (productIds.length === 0) return new Set();
    const products = await this.products.findByIds(toRequestContext(ctx), productIds);
    return new Set(products.filter((product) => product.enabled).map((product) => String(product.id)));
  }
}
