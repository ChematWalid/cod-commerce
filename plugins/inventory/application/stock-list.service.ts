import type { StockListPage, StockListQuery, StockProductView, StockVariantView, TenantScope } from '@cod/shared';
import type { GoodsAtCarriers, StockFilter, StockReach, StockRow, StockRows } from '../domain/ports/stock-reads.port';
import { type ListLocationPorts, placesInList } from './list-locations';
import type { DoubtedUnits, DoubtsByVariant } from './doubted-units';
import { pageWithin } from './page-within';
import { inDoubtOf, stockItemViewOf } from './stock-item-views';

export interface StockListPorts extends ListLocationPorts {
  readonly rows: StockRows;
  readonly goods: GoodsAtCarriers;
  readonly doubts: Pick<DoubtedUnits, 'of'>;
}

type ListQuery = Omit<StockListQuery, 'storeIds'>;
type UnitsOfVariant = ReadonlyMap<string, number>;

export class StockListService {
  constructor(private readonly ports: StockListPorts) {}

  async page(scope: TenantScope, reach: StockReach, query: ListQuery): Promise<StockListPage> {
    const atCarrier = await this.ports.goods.atCarrierOf(scope, reach.storeIds);
    const filter = filterOf(reach, query, atCarrier);
    const { rows: productIds, pageInfo } = await pageWithin<string, string>(query, {
      read: (window) => this.ports.rows.productIds(scope, filter, window),
      positionOf: (productId) => productId,
      cursorOf: (productId) => productId,
    });
    const rows = await this.ports.rows.ofProducts(scope, filter, productIds);
    const variantIds = rows.map(({ variantId }) => variantId);
    const doubts = await this.ports.doubts.of(scope, reach.storeIds, variantIds);
    const places = await placesInList(this.ports, scope, rows, reach.placedStoreIds);
    const viewOf = (row: StockRow): StockVariantView => {
      const view = variantViewOf(row, reach, { atCarrier, doubts });
      const held = places.get(row.variantId);
      return held === undefined ? view : { ...view, places: held };
    };
    return {
      items: productsOf(rows, viewOf),
      pageInfo,
    };
  }
}

function filterOf(
  { storeIds }: StockReach,
  { status, productId, q: search }: ListQuery,
  atCarrier: UnitsOfVariant,
): StockFilter {
  if (status !== 'at-carrier') return { storeIds, productId, search, status };
  const variantIds = [...atCarrier].filter(([, units]) => units > 0).map(([variantId]) => variantId);
  return { storeIds, productId, search, variantIds };
}

interface UnitsElsewhere {
  readonly atCarrier: UnitsOfVariant;
  readonly doubts: DoubtsByVariant;
}

const variantViewOf = (row: StockRow, reach: StockReach, { atCarrier, doubts }: UnitsElsewhere): StockVariantView => ({
  ...stockItemViewOf(row, row, { levels: true, prices: reach.pricedStoreIds.has(row.storeId) }),
  ...(row.isRemoved ? { sellable: 0 } : {}),
  productId: row.productId,
  name: row.name,
  sku: row.sku,
  atCarrier: atCarrier.get(row.variantId) ?? 0,
  isLow: row.isLow,
  isOut: row.isOut,
  isRemoved: row.isRemoved,
  hasOtherOptions: row.hasOtherOptions,
  ...inDoubtOf(doubts.get(row.variantId)),
});

function productsOf(rows: readonly StockRow[], viewOf: (row: StockRow) => StockVariantView): StockProductView[] {
  const products = new Map<string, StockProductView>();
  for (const row of rows) {
    const { storeId, productId, title } = row;
    const variants = products.get(productId)?.variants ?? [];
    products.set(productId, { storeId, productId, title, variants: [...variants, viewOf(row)] });
  }
  return [...products.values()];
}
