import { asOperationContext, BusinessStoreDirectory, requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { parseCoreId } from '../domain/core-id';
import { type StoreProductsQuery, VendureProductFactsQuery } from './vendure-product-facts.query';

interface StoreProductPosition {
  readonly productId: string;
  readonly storeId: string;
}

interface StoreProductsPage {
  readonly storeId?: string;
  readonly search?: string;
  readonly after?: StoreProductPosition;
  readonly limit: number;
}

const BEFORE_EVERY_CHANNEL = 0;

/** The products of a business's open stores by name, newest first, hidden ones and drafts too; it checks no permission. */
@Injectable()
export class StoreProductsReader {
  constructor(
    private readonly directory: BusinessStoreDirectory,
    private readonly products: VendureProductFactsQuery,
  ) {}

  async page(scope: TenantScope, { storeId, search = '', after, limit }: StoreProductsPage) {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('Store products are read within a request or a job');
    const stores = (await this.directory.storesOf(asOperationContext(ctx), scope.businessId)).filter(
      ({ id, status }) => status !== 'archived' && (storeId === undefined || id === storeId),
    );
    const positionOf = (position: StoreProductPosition): StoreProductsQuery['after'] => {
      const productId = parseCoreId(position.productId);
      if (productId === undefined) return null;
      const channelId = stores.find(({ id }) => id === position.storeId)?.channelId ?? BEFORE_EVERY_CHANNEL;
      return { productId, channelId };
    };
    const rows = await this.products.inStores(ctx, {
      channelIds: stores.map(({ channelId }) => channelId),
      after: after === undefined ? null : positionOf(after),
      search: search === '' ? null : search,
      limit,
    });
    const storeOf = new Map(stores.map(({ id, channelId }) => [channelId, id]));
    return rows.flatMap(({ productId, channelId, name }) => {
      const inStore = storeOf.get(channelId);
      return inStore === undefined ? [] : [{ id: productId, name, storeId: inStore }];
    });
  }
}
