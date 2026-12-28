import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { parseCoreId } from '../domain/core-id';
import type { StoreScope } from '../domain/store-scope';
import { CatalogStoreContexts } from './store-context';
import { type StockVariantRow, VendureProductFactsQuery } from './vendure-product-facts.query';

/** What stock needs to know of a store's live variants, by variant id; any other id is left out. */
@Injectable()
export class CatalogStockVariants {
  constructor(
    private readonly contexts: CatalogStoreContexts,
    private readonly query: VendureProductFactsQuery,
  ) {}

  async of(
    ctx: RequestContext,
    scope: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, StockVariantRow>> {
    await this.contexts.assertScope(ctx, scope);
    const ids = variantIds.map(parseCoreId).filter((id) => id !== undefined);
    const rows = await this.query.stockVariants(ctx, ids);
    return new Map(rows.map((row) => [row.variantId, row]));
  }
}
