import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { DoubtsByVariant } from '../../application/doubted-units';
import { StockListService } from '../../application/stock-list.service';
import { StockSummaryService } from '../../application/stock-summary.service';
import { totalOf } from '../../domain/inventory-totals';
import type { StockFilter, StockReach, StockRow } from '../../domain/ports/stock-reads.port';

const SCOPE = { businessId: toBusinessId('7') };
const reachOf = (storeIds: readonly string[], priced: readonly string[]): StockReach => ({
  storeIds,
  pricedStoreIds: new Set(priced),
});

const rowOf = (variantId: string, productId: string, more: Partial<StockRow> = {}): StockRow => ({
  ...{ id: `9${variantId}`, variantId, productId, storeId: '5', title: `P${productId}`, name: `V${variantId}` },
  ...{ sku: '', onHand: 5, allocated: 2, damagedQty: 1, lowQuantity: 4, unitCost: 900, isLow: true, isOut: false },
  shelfCounts: 0,
  ...more,
});

const listing = (
  rows: readonly StockRow[],
  atCarrier: Readonly<Record<string, number>> = {},
  doubts: DoubtsByVariant = new Map(),
) => {
  const asked: StockFilter[] = [];
  const service = new StockListService({
    doubts: { of: () => Promise.resolve(doubts) },
    goods: { atCarrierOf: () => Promise.resolve(new Map(Object.entries(atCarrier))) },
    rows: {
      productIds: (_scope, filter, { limit }) => {
        asked.push(filter);
        return Promise.resolve([...new Set(rows.map(({ productId }) => productId))].slice(0, limit));
      },
      ofProducts: (_scope, _filter, ids) => Promise.resolve(rows.filter(({ productId }) => ids.includes(productId))),
      ofStore: () => Promise.resolve(rows),
      standingOf: () => Promise.resolve({ lowCount: 0, outCount: 0 }),
    },
  });
  return { service, asked };
};

describe('a page of the stock list', () => {
  it('puts the variants inside their product and says whether more products follow', async () => {
    const { service } = listing([rowOf('43', '9'), rowOf('44', '9'), rowOf('41', '8')], { '44': 3 });

    const first = await service.page(SCOPE, reachOf(['5'], ['5']), { limit: 1 });
    const whole = await service.page(SCOPE, reachOf(['5'], ['5']), { limit: 2 });

    expect(first.items.map(({ productId, title }) => [productId, title])).toEqual([['9', 'P9']]);
    expect(first.items[0]?.variants.map(({ variantId, atCarrier }) => [variantId, atCarrier])).toEqual([
      ['43', 0],
      ['44', 3],
    ]);
    expect([first, whole].map(({ pageInfo }) => [pageInfo.endCursor, pageInfo.hasNextPage])).toEqual([
      ['9', true],
      ['8', false],
    ]);
  });

  it('shows prices only of the stores where the member may see them', async () => {
    const { service } = listing([rowOf('43', '9'), rowOf('41', '8', { storeId: '6' })]);

    const { items } = await service.page(SCOPE, reachOf(['5', '6'], ['6']), { limit: 50 });

    expect(items.map(({ variants }) => variants.map((variant) => 'price' in variant))).toEqual([[false], [true]]);
  });

  it('tells the units in doubt of a variant apart, and says nothing of the others', async () => {
    const inDoubt = [{ units: 2, orderNumber: '1042' }];
    const { service } = listing([rowOf('43', '9'), rowOf('44', '9')], {}, new Map([['43', inDoubt]]));

    const { items } = await service.page(SCOPE, reachOf(['5'], []), { limit: 50 });

    expect(items[0]?.variants.map((variant) => variant.inDoubt)).toEqual([inDoubt, undefined]);
  });

  it('asks for the variants at a carrier by what the totals count there', async () => {
    const { service, asked } = listing([], { '43': 2, '44': 0 });

    await service.page(SCOPE, reachOf(['5'], []), { limit: 50, status: 'at-carrier' });

    expect(asked).toEqual([{ storeIds: ['5'], search: undefined, variantIds: ['43'] }]);
  });
});

describe('the stock tiles', () => {
  const BIG = 2_147_483_647;
  const total = totalOf([
    { units: BIG, unitCost: BIG },
    { units: 3, unitCost: null },
  ]);
  const service = new StockSummaryService({
    rows: { standingOf: () => Promise.resolve({ lowCount: 2, outCount: 1 }) },
    totals: { totalsOf: () => Promise.resolve({ onShelf: total, sellable: total, atCarrier: total, damaged: total }) },
  });

  it('give a value past every number as text, and units without a price apart', async () => {
    expect(await service.of(SCOPE, reachOf(['5'], ['5']))).toMatchObject({
      onShelf: { units: BIG + 3, value: '4611686014132420609', unitsWithoutPrice: 3 },
      lowCount: 2,
      outCount: 1,
    });
  });

  it('give units alone when one counted store hides its prices', async () => {
    const { onShelf, sellable, atCarrier, damaged } = await service.of(SCOPE, reachOf(['5', '6'], ['5']));

    for (const tile of [onShelf, sellable, atCarrier, damaged]) expect(tile).toEqual({ units: BIG + 3 });
  });
});
