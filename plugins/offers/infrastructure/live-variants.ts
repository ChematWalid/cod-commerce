import { Injectable } from '@nestjs/common';
import { type Product, ProductService, type ProductVariant, ProductVariantService } from '@vendure/core';
import { parseCoreId } from '../domain/core-id';
import type { LiveVariantsPort } from '../domain/ports/live-variants.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { toRequestContext } from './request-scope';

const isStored = ({ deletedAt }: ProductVariant): boolean => deletedAt === null;

interface ExistingVariant {
  readonly variant: ProductVariant;
  readonly product: Pick<Product, 'enabled'>;
}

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

  async existingIdsAmong(ctx: OperationContext, variantIds: readonly string[]): Promise<ReadonlySet<string>> {
    const existing = await this.existing(ctx, variantIds);
    return new Set(existing.map(({ variant }) => String(variant.id)));
  }

  async among(ctx: OperationContext, variantIds: readonly string[]): Promise<readonly ProductVariant[]> {
    const existing = await this.existing(ctx, variantIds);
    return existing.filter(({ variant, product }) => variant.enabled && product.enabled).map(({ variant }) => variant);
  }

  private async existing(ctx: OperationContext, variantIds: readonly string[]): Promise<readonly ExistingVariant[]> {
    const ids = [...new Set(variantIds.flatMap((variantId) => parseCoreId(variantId) ?? []))];
    if (ids.length === 0) return [];
    const found = await this.variants.findByIds(toRequestContext(ctx), ids);
    const variants = found.filter(isStored);
    const products = await this.productsOf(ctx, variants);
    return variants.flatMap((variant) => {
      const product = products.get(String(variant.productId));
      return product === undefined ? [] : [{ variant, product }];
    });
  }

  private async productsOf(
    ctx: OperationContext,
    variants: readonly ProductVariant[],
  ): Promise<ReadonlyMap<string, Product>> {
    const productIds = [...new Set(variants.map((variant) => String(variant.productId)))];
    if (productIds.length === 0) return new Map();
    const products = await this.products.findByIds(toRequestContext(ctx), productIds);
    return new Map(products.map((product) => [String(product.id), product]));
  }
}
