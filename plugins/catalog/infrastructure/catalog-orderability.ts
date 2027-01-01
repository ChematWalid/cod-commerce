import type { LineProblem } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { PRODUCT_SETTINGS_REPOSITORY, SALE_STATES } from '../application/tokens';
import { PACK_PRODUCT_TYPE } from '../domain/constants';
import { type CoreId, parseCoreId, toCoreId } from '../domain/core-id';
import { asOperationContext } from '../domain/ports/operation-context';
import type { ProductSettingsRepositoryPort } from '../domain/ports/product-settings-repository.port';
import type { SaleStatesPort } from '../domain/ports/sale-states.port';
import { DEFAULT_PRODUCT_SETTINGS } from '../domain/product-settings';
import { stockProblemOf } from '../domain/sold-out';
import type { StoreScope } from '../domain/store-scope';
import { CatalogStoreContexts } from './store-context';
import { type StockVariantRow, VendureProductFactsQuery } from './vendure-product-facts.query';

export interface OrderedUnits {
  readonly variantId: string;
  readonly quantity: number;
}

/** What keeps a buyer from ordering these units now, by variant: only what takes no orders when out is refused. */
@Injectable()
export class CatalogOrderability {
  constructor(
    private readonly contexts: CatalogStoreContexts,
    private readonly variants: VendureProductFactsQuery,
    @Inject(SALE_STATES) private readonly saleStates: SaleStatesPort,
    @Inject(PRODUCT_SETTINGS_REPOSITORY) private readonly settings: ProductSettingsRepositoryPort,
  ) {}

  async problemsOf(ctx: RequestContext, scope: StoreScope, lines: readonly OrderedUnits[]): Promise<LineProblem[]> {
    await this.contexts.assertScope(ctx, scope);
    const wanted = unitsByVariant(lines);
    const rows = await this.variants.stockVariants(
      ctx,
      [...wanted.keys()].map(parseCoreId).filter((id) => id !== undefined),
    );
    const packs = productIdsOf(rows.filter(isOfPack));
    const stopped = await this.stoppedWhenOut(ctx, scope, productIdsOf(rows.filter((row) => !isOfPack(row))));
    const states = await this.saleStates.of(asOperationContext(ctx), scope, [...packs, ...stopped]);
    return rows.flatMap(({ variantId, productId }) => {
      const state = states.get(toCoreId(productId));
      const reason = state === undefined ? null : stockProblemOf(state, variantId, wanted.get(variantId) ?? 0);
      return reason === null ? [] : [{ variantId, reason }];
    });
  }

  private async stoppedWhenOut(
    ctx: RequestContext,
    scope: StoreScope,
    productIds: readonly CoreId[],
  ): Promise<CoreId[]> {
    const saved = await this.settings.findByProducts(asOperationContext(ctx), scope, productIds);
    const allowsWhenOut = new Map(saved.map((settings) => [settings.productId, settings.allowOutOfStockOrders]));
    return productIds.filter((id) => !(allowsWhenOut.get(id) ?? DEFAULT_PRODUCT_SETTINGS.allowOutOfStockOrders));
  }
}

const isOfPack = ({ productType }: StockVariantRow): boolean => productType === PACK_PRODUCT_TYPE;

const productIdsOf = (rows: readonly StockVariantRow[]): CoreId[] => [
  ...new Set(rows.map(({ productId }) => toCoreId(productId))),
];

function unitsByVariant(lines: readonly OrderedUnits[]): ReadonlyMap<string, number> {
  const units = new Map<string, number>();
  for (const { variantId, quantity } of lines) units.set(variantId, (units.get(variantId) ?? 0) + quantity);
  return units;
}
