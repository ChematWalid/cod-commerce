import { PACK_PRODUCT_TYPE } from '@cod/plugin-catalog';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type Product, ProductService, ProductVariantService } from '@vendure/core';
import type { VariantName, VariantNames } from '../../domain/ports/order-detail.port';
import { OrderStoreChannels } from '../order-store-channels';

const isPack = ({ customFields }: Pick<Product, 'customFields'>): boolean =>
  'type' in customFields && customFields.type === PACK_PRODUCT_TYPE;

/** {@link VariantNames} from Vendure's catalogue on the order's store channel (the names an order line shows). */
@Injectable()
export class CatalogueVariantNames implements VariantNames {
  constructor(
    private readonly stores: OrderStoreChannels,
    private readonly variants: ProductVariantService,
    private readonly products: ProductService,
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
  async packsAmong(scope: TenantScope, storeId: string, productIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (productIds.length === 0) return new Set();
    const ctx = await this.stores.onStore(scope, storeId);
    const found = await this.products.findByIds(ctx, [...productIds], []);
    return new Set(found.filter(isPack).map(({ id }) => String(id)));
  }
}
