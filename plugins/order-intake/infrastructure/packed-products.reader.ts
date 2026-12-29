import { Injectable } from '@nestjs/common';
import { ProductVariantService } from '@vendure/core';
import type { PackedProducts } from '../domain/order-goods';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { PackedProductsPort } from '../domain/ports/order-goods.port';
import { toRequestContext } from './request-context';

@Injectable()
export class VendurePackedProducts implements PackedProductsPort {
  constructor(private readonly variants: ProductVariantService) {}

  async of(ctx: OperationContext, variantIds: readonly string[]): Promise<PackedProducts> {
    if (variantIds.length === 0) return new Map();
    const variants = await this.variants.findByIds(toRequestContext(ctx), [...variantIds]);
    return new Map(
      variants.map(({ id, productId, listPrice }) => [String(id), { productId: String(productId), listPrice }]),
    );
  }
}
