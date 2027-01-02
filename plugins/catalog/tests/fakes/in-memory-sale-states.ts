import { PACK_PRODUCT_TYPE } from '../../domain/constants';
import type { CoreId } from '../../domain/core-id';
import type { OperationContext } from '../../domain/ports/operation-context';
import type { SaleStatesPort } from '../../domain/ports/sale-states.port';
import type { ProductRecord } from '../../domain/product';
import type { ProductSaleState } from '../../domain/sold-out';
import type { StoreScope } from '../../domain/store-scope';
import type { InMemoryProductCatalog } from './in-memory-product-catalog';
import type { InMemoryProductSettingsRepository } from './in-memory-product-settings-repository';
import { inStore } from './store-rows';

export class InMemorySaleStates implements SaleStatesPort {
  readonly unitsLeft = new Map<string, number>();
  readonly shortPacks = new Set<string>();
  readonly stoppedPacks = new Set<string>();
  reads = 0;

  constructor(
    private readonly products: InMemoryProductCatalog,
    private readonly settings: InMemoryProductSettingsRepository,
  ) {
    products.isSoldOut = (scope, record) => this.stateOf(scope, record).soldOut;
  }

  async of(
    ctx: OperationContext,
    scope: StoreScope,
    productIds: readonly CoreId[],
  ): Promise<ReadonlyMap<CoreId, ProductSaleState>> {
    this.reads += 1;
    const { items } = await this.products.list(ctx, { productIds, skip: 0, take: productIds.length });
    return new Map(items.map((record) => [record.id, this.stateOf(scope, record)]));
  }

  private stateOf(scope: StoreScope, { id, type, variants }: ProductRecord): ProductSaleState {
    const visible = variants.filter(({ isHidden }) => !isHidden);
    const unitsLeft = new Map(
      variants.flatMap((variant) => {
        const left = this.unitsLeft.get(variant.id);
        return left === undefined ? [] : [[variant.id, left] as const];
      }),
    );
    const countedFromStock = visible.length > 0 && visible.every((variant) => this.unitsLeft.has(variant.id));
    const isMarked = this.settings.rows.some((row) => inStore(scope, row) && row.productId === id && row.soldOut);
    const isSwitchedOff = isMarked && !countedFromStock;
    const isShort = visible.length > 0 && visible.every((variant) => this.shortPacks.has(variant.id));
    const isEmpty = countedFromStock && visible.every((variant) => (unitsLeft.get(variant.id) ?? 1) <= 0);
    return {
      isPack: type === PACK_PRODUCT_TYPE,
      countedFromStock,
      isSwitchedOff,
      soldOut: isSwitchedOff || isEmpty || isShort,
      unitsLeft,
      shortPacks: this.shortPacks,
      stoppedPacks: this.stoppedPacks,
    };
  }
}
