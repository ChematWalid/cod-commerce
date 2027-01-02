import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { type CoreId, parseCoreId } from '../domain/core-id';
import type { StoreScope } from '../domain/store-scope';
import { CatalogStoreContexts } from './store-context';
import { type StockVariantRow, VendureProductFactsQuery } from './vendure-product-facts.query';

type VariantsAsked = readonly [ctx: RequestContext, scope: StoreScope, variantIds: readonly string[]];

/** What stock needs to know of a store's variants, by variant id: the live ones, or with the removed ones; any other id is left out. */
@Injectable()
export class CatalogStockVariants {
  constructor(
    private readonly contexts: CatalogStoreContexts,
    private readonly query: VendureProductFactsQuery,
  ) {}

  of(...asked: VariantsAsked): Promise<ReadonlyMap<string, StockVariantRow>> {
    return this.read(asked, (ctx, ids) => this.query.stockVariants(ctx, ids));
  }

  withRemoved(...asked: VariantsAsked): Promise<ReadonlyMap<string, StockVariantRow>> {
    return this.read(asked, (ctx, ids) => this.query.keptVariants(ctx, ids));
  }

  private async read(
    [ctx, scope, variantIds]: VariantsAsked,
    rowsOf: (ctx: RequestContext, ids: readonly CoreId[]) => Promise<readonly StockVariantRow[]>,
  ): Promise<ReadonlyMap<string, StockVariantRow>> {
    await this.contexts.assertScope(ctx, scope);
    const rows = await rowsOf(
      ctx,
      variantIds.map(parseCoreId).filter((id) => id !== undefined),
    );
    return new Map(rows.map((row) => [row.variantId, row]));
  }
}
