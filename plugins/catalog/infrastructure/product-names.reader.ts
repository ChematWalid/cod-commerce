import { asOperationContext, BusinessStoreDirectory, requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { parseCoreId } from '../domain/core-id';
import { VendureProductFactsQuery } from './vendure-product-facts.query';

/** The names of a business's products, deleted ones too, by id; another business's product is left out. */
@Injectable()
export class ProductNamesReader {
  constructor(
    private readonly directory: BusinessStoreDirectory,
    private readonly products: VendureProductFactsQuery,
  ) {}

  async of(scope: TenantScope, productIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const ids = [...new Set(productIds.map(parseCoreId).filter((id) => id !== undefined))];
    if (ids.length === 0) return new Map();
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('Product names are read within a request or a job');
    const stores = await this.directory.storesOf(asOperationContext(ctx), scope.businessId);
    const channelIds = stores.map(({ channelId }) => channelId);
    const rows = await this.products.names(ctx, channelIds, ids);
    return new Map(rows.map(({ productId, name }) => [productId, name]));
  }
}
