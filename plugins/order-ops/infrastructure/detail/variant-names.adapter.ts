import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ProductVariantService } from '@vendure/core';
import type { VariantName, VariantNames } from '../../domain/ports/order-detail.port';
import { OrderStoreChannels } from '../order-store-channels';

/** {@link VariantNames} from Vendure's catalogue on the order's store channel (the names an order line shows). */
@Injectable()
export class CatalogueVariantNames implements VariantNames {
  constructor(
    private readonly stores: OrderStoreChannels,
    private readonly variants: ProductVariantService,
  ) {}

  async namesOf(
    scope: TenantScope,
    storeId: string,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, VariantName>> {
    if (variantIds.length === 0) return new Map();
    const ctx = await this.stores.onStore(scope, storeId);
    const found = await this.variants.findByIds(ctx, [...variantIds]);
    return new Map(found.map((variant) => [String(variant.id), { name: variant.name, sku: variant.sku }]));
  }
}
