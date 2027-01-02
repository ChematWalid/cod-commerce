import { INVENTORY_ERROR_CODES, type MissingCostView, type MissingPackagingCostView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  buyPricesParamsOf,
  fillBodyOf,
  firstPriceOf,
  gapWordsOf,
  itemToFill,
  nextGapIdOf,
  parseBuyPricesSearch,
  type UnpricedItem,
  unpricedPackagingsOf,
  unpricedProductsOf,
} from '../../dashboard/model/buy-prices';
import { InventoryApiError } from '../../dashboard/model/errors';

const STORE = { storeId: '11', storeName: 'Main', isStoreArchived: false };
const GAP = { ...STORE, name: 'Red', orders: 2, lostUnits: 0, missing: 2, mayFill: true };
const shirt = (change: Partial<MissingCostView> = {}): UnpricedItem =>
  unpricedProductsOf([
    {
      ...{ ...GAP, productId: '4', variantId: '42', title: 'Shirt', sku: 'S-1', units: 3 },
      ...{ isCounted: true, price: null, ...change },
    },
  ])[0] as UnpricedItem;
const box = (change: Partial<MissingPackagingCostView> = {}): UnpricedItem =>
  unpricedPackagingsOf([{ ...GAP, packagingId: '42', price: null, ...change }])[0] as UnpricedItem;

describe('the address of the missing buy prices', () => {
  it('reads the days and the store of a report, also when the router made a number of the store', () => {
    const search = parseBuyPricesSearch({ from: '2026-12-01', to: '2026-12-31', store: 11, tab: 'x' });

    expect(search).toEqual({ from: '2026-12-01', to: '2026-12-31', store: '11' });
    expect(buyPricesParamsOf(search)).toMatchObject({ from: '2026-12-01', to: '2026-12-31', storeIds: '11' });
  });

  it('asks for every day when one end of the days is missing', () => {
    const params = buyPricesParamsOf(parseBuyPricesSearch({ from: '2026-12-01', to: 'soon' }));

    expect([params['from'], params['to']]).toEqual([undefined, undefined]);
  });
});

describe('a row without a buy price', () => {
  it('keeps a product and packaging of the same number apart', () => {
    expect(shirt().id).not.toBe(box().id);
  });

  it('says its orders and what was lost on the shelf, and only what there is', () => {
    const idsOf = (change: Partial<MissingCostView>) => gapWordsOf(shirt(change)).map(({ id }) => id);

    expect(idsOf({})).toEqual(['inventory.unpriced-orders']);
    expect(idsOf({ orders: 0, lostUnits: 3, missing: 1 })).toEqual(['inventory.unpriced-lost']);
    expect(idsOf({ lostUnits: 3, missing: 3 })).toHaveLength(2);
  });

  it('has words of its own for units that were put back', () => {
    const wordsOf = (lostUnits: number) => gapWordsOf(shirt({ orders: 0, lostUnits, missing: 1 }));

    expect([1, 0, -1].map(wordsOf)).toEqual([
      [{ id: 'inventory.unpriced-lost', values: { count: 1 } }],
      [{ id: 'inventory.unpriced-put-back', values: { count: 0 } }],
      [{ id: 'inventory.unpriced-put-back', values: { count: 1 } }],
    ]);
  });

  it('gives no advice for new orders of an archived store, which has none', () => {
    const archived = { isStoreArchived: true };

    expect([shirt(archived), shirt({ ...archived, isCounted: false }), box(archived)].map(nextGapIdOf)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('says where new orders get their price only while there is none', () => {
    expect([shirt({ price: 900 }), shirt(), shirt({ isCounted: false }), box()].map(nextGapIdOf)).toEqual([
      undefined,
      'inventory.unpriced-next-stock',
      'inventory.unpriced-next-uncounted',
      'inventory.unpriced-next-packaging',
    ]);
  });
});

describe('filling in the price of a row', () => {
  it('starts from the price it has now, or from nothing', () => {
    expect([firstPriceOf(shirt({ price: 0 })), firstPriceOf(shirt())]).toEqual(['0', '']);
  });

  it('asks for what the member saw, in the store of the row', () => {
    expect(fillBodyOf('900', shirt())).toEqual({ variantId: '42', storeId: '11', unitCost: 900, seen: 2 });
    expect(fillBodyOf('0', box())).toEqual({ packagingId: '42', storeId: '11', unitCost: 0, seen: 2 });
  });

  it.each(['', ' ', '9.5', '-1', 'ten'])('takes no price written as "%s"', (typed) => {
    expect(fillBodyOf(typed, shirt())).toBeNull();
  });

  it('shows what was opened until the server says it changed, and then what the list says', () => {
    const [shown, listed] = [shirt(), shirt({ missing: 3 })];
    const changed = new InventoryApiError(409, INVENTORY_ERROR_CODES.ORDER_COSTS_CHANGED);

    expect(itemToFill({ shown, listed }, null)).toBe(shown);
    expect(itemToFill({ shown, listed }, changed)).toBe(listed);
    expect(itemToFill({ shown, listed: undefined }, changed)).toBeUndefined();
  });
});
