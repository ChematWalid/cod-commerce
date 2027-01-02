import { STOCK_STORES_MAX, type StockEntryView, type StockVariantView, vendurePermissionName } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { authorOf, changeOf, countedWordsOf, reasonLabelIdOf, signOf } from '../../dashboard/model/entry-view';
import {
  changeOfferOf,
  changesOf,
  choiceAmong,
  offersAllStores,
  flagOf,
  heldByStore,
  isOpen,
  itemNowOf,
  showsActions,
  showsPrices,
  storesHolding,
  sumsOf,
  withToggled,
} from '../../dashboard/model/stock-view';

const entry = (change: Partial<StockEntryView>): StockEntryView => ({
  ...{
    id: '1',
    recordedAt: '2026-12-28T15:28:51.144Z',
    storeId: '3',
    productId: '4',
    variantId: '5',
    packagingId: null,
  },
  ...{ itemName: 'Cap', itemSku: '', kind: 'units', reason: 'received', bucket: 'shelf', direction: 'in' },
  ...{ quantity: 4, note: null, member: null, order: null },
  ...change,
});

describe('a movement in words', () => {
  it('shows units with their sign', () => {
    expect(changeOf(entry({}))).toEqual({ kind: 'units', quantity: 4 });
    expect([signOf(entry({})), signOf(entry({ direction: 'out' }))]).toEqual(['+', '−']);
  });

  it.each([
    ['shelf-unchanged', 'inventory.entry-shelf-unchanged'],
    ['counted-since', 'inventory.entry-counted-since'],
    ['counted-none', 'inventory.entry-counted-none'],
    ['counted', 'inventory.entry-counted'],
  ] as const)('never reads as units that moved: %s', (kind, id) => {
    expect(changeOf(entry({ kind, quantity: null, direction: 'none' }))).toEqual({ kind: 'words', words: { id } });
  });

  it('shows a price only to a member who gets it', () => {
    const priced = entry({ kind: 'price', quantity: null, price: 1100, previousPrice: 900 });
    const hidden = entry({ kind: 'price', quantity: null });

    expect(changeOf(priced)).toEqual({ kind: 'price', from: 900, to: 1100 });
    expect(changeOf({ ...priced, previousPrice: null })).toEqual({ kind: 'price', from: null, to: 1100 });
    expect(changeOf(hidden)).toEqual({ kind: 'words', words: { id: 'inventory.entry-price-changed' } });
  });

  it('says of each unconfirmed order whether its units were counted, and names only one the member gets', () => {
    const of = (order: { id: string; orderNumber: string | null } | null, isCounted: boolean) =>
      countedWordsOf({ order, units: 2, isCounted });

    expect(of({ id: '7', orderNumber: '1001' }, true)).toMatchObject({
      id: 'inventory.entry-counted-shipment',
      values: { count: 2, counted: 'yes', order: expect.stringContaining('1001') as string },
    });
    expect([of(null, false), of({ id: '7', orderNumber: null }, false)]).toEqual(
      Array.from({ length: 2 }, () => ({
        id: 'inventory.entry-counted-shipment-unnamed',
        values: { count: 2, counted: 'no' },
      })),
    );
  });

  it('says who did it, or that nobody did', () => {
    expect(authorOf({ member: { id: '1', name: 'Amina' } })).toBe('Amina');
    expect(authorOf({ member: { id: '1', name: null } })).toEqual({ id: 'inventory.by-outsider' });
    expect(authorOf({ member: null })).toEqual({ id: 'inventory.by-system' });
  });
});

describe('the reason of a movement', () => {
  it('says a write-off was undone when its units come back', () => {
    const reasons = (['out', 'in'] as const).map((direction) =>
      reasonLabelIdOf({ reason: 'missing_written_off', direction }),
    );

    expect(reasons).toEqual(['inventory.reason-missing-written-off', 'inventory.reason-write-off-undone']);
    expect(reasonLabelIdOf({ reason: 'missing_found', direction: 'in' })).toBe('inventory.reason-missing-found');
  });
});

const IN_SALE = { isRemoved: false, hasOtherOptions: false } as const;

describe('the stock list', () => {
  const size = (onHand: number, price?: number) => ({
    ...{ id: '1', variantId: '1', productId: '1', name: 'M', sku: '', isLow: false, isOut: false, ...IN_SALE },
    ...{ onHand, sellable: onHand - 1, atCarrier: 2, damaged: 3, price },
  });

  it('flags only what needs a look, and sold out before low', () => {
    expect([
      flagOf({ isOut: true, isLow: true }),
      flagOf({ isOut: false, isLow: true }),
      flagOf({ isOut: false, isLow: false }),
    ]).toEqual(['out', 'low', null]);
  });

  it('adds up the sizes of a product', () => {
    expect(sumsOf({ variants: [size(5), size(1)] })).toEqual({ onHand: 6, sellable: 4, atCarrier: 4, damaged: 6 });
  });

  it('has prices only when the server sends them', () => {
    const product = { storeId: '1', productId: '1', title: 'Shirt' };

    expect(showsPrices([{ ...product, variants: [size(1)] }])).toBe(false);
    expect(showsPrices([{ ...product, variants: [size(1), size(1, 900)] }])).toBe(true);
  });

  it('opens and closes one product against what the rest do', () => {
    const closed = { byDefault: false, toggled: new Set<string>() };
    const one = withToggled(closed, '7');

    expect([isOpen(closed, '7'), isOpen(one, '7'), isOpen(withToggled(one, '7'), '7')]).toEqual([false, true, false]);
    expect(isOpen({ ...one, byDefault: true }, '7')).toBe(false);
  });

  it('covers only the stores where the member may see stock', () => {
    const stores = [
      { id: '1', name: 'A', channelId: '11' },
      { id: '2', name: 'B', channelId: '12' },
    ];
    const channels = [
      { id: '11', permissions: [vendurePermissionName('inventory.stock.view')] },
      { id: '12', permissions: [vendurePermissionName('orders.view')] },
    ];

    expect(storesHolding('inventory.stock.view', stores, heldByStore(stores, channels)).map(({ id }) => id)).toEqual([
      '1',
    ]);
  });
});

describe('what a member can change on a row', () => {
  const PLACES = [{ locationId: '7', name: 'Shop', quantity: 1 }];
  const reachWith = (...keys: readonly string[]) => ({
    activeStoreId: '1',
    held: new Set(['inventory.stock.view']),
    heldElsewhere: new Map([['2', new Set(['inventory.stock.view', ...keys])]]),
  });
  const product = (storeId: string) => {
    const variant = {
      id: '1',
      variantId: '1',
      productId: '1',
      name: 'Cap',
      sku: '',
      atCarrier: 0,
      isLow: false,
      isOut: false,
      ...IN_SALE,
    };
    return { storeId, variants: [variant] };
  };

  it.each([
    ['inventory.stock.adjust'],
    ['inventory.stock.stop-counting'],
    ['inventory.low-stock.edit'],
    ['inventory.buy-prices', 'inventory.buy-prices.edit'],
  ])('opens another store where the member holds %s', (...keys) => {
    expect(changeOfferOf('2', IN_SALE, reachWith(...keys))).toBe('switch');
  });

  it('opens no other store where the member may only look, or sees prices without changing them', () => {
    const offers = [reachWith(), reachWith('inventory.buy-prices'), reachWith('inventory.stock.add')].map((reach) =>
      changeOfferOf('2', IN_SALE, reach),
    );

    expect(offers).toEqual([null, null, null]);
  });

  it('opens another store to move units only for a row that has locations to move between', () => {
    const reach = reachWith('inventory.stock.transfer');

    expect([changeOfferOf('2', { ...IN_SALE, places: PLACES }, reach), changeOfferOf('2', IN_SALE, reach)]).toEqual([
      'switch',
      null,
    ]);
  });

  it('goes by the keys of the store of the row, not those of the open store', () => {
    const reach = { ...reachWith(), held: new Set(['inventory.stock.adjust']) };

    expect(['1', '2', '3'].map((storeId) => changeOfferOf(storeId, IN_SALE, reach))).toEqual(['here', null, null]);
  });

  it('moves units to another option only where the product has one, and never stops counting a removed option', () => {
    const held = new Set(['inventory.stock.adjust', 'inventory.stock.stop-counting']);
    const offered = (row: Partial<typeof IN_SALE | Record<keyof typeof IN_SALE, boolean>>) => [
      ...changesOf(held, { ...IN_SALE, ...row }),
    ];

    expect(offered({})).toEqual(['adjust', 'stop']);
    expect(offered({ hasOtherOptions: true })).toEqual(['adjust', 'move-to-option', 'stop']);
    expect(offered({ hasOtherOptions: true, isRemoved: true })).toEqual(['adjust', 'move-to-option']);
  });

  it('gives the list no actions column when every row is of a store where nothing can be changed', () => {
    const reach = reachWith();

    expect([showsActions([product('2')], reach), showsActions([product('2'), product('1')], reach)]).toEqual([
      ...[false, true],
    ]);
    expect(showsActions([product('2')], reachWith('inventory.stock.adjust'))).toBe(true);
  });
});

describe('the item of an open dialog', () => {
  const item = (id: string, onHand: number): StockVariantView => ({
    ...{
      id,
      variantId: id,
      name: 'Cap',
      sku: '',
      onHand,
      atCarrier: 0,
      isLow: false,
      isOut: false,
      productId: '1',
      ...IN_SALE,
    },
  });

  it('is the one the list shows now, or the one it was opened with once the list has none', () => {
    const opened = item('1', 5);
    const products = [{ variants: [item('2', 1)] }, { variants: [item('1', 7)] }];

    expect(itemNowOf(products, opened).onHand).toBe(7);
    expect(itemNowOf([], opened)).toBe(opened);
  });
});

describe('all my stores', () => {
  const stores = (count: number) =>
    Array.from({ length: count }, (_none, index) => ({ id: String(index), name: 'Shop', channelId: String(index) }));

  it('is shown for as many stores as one request may name', () => {
    expect(choiceAmong(stores(STOCK_STORES_MAX), 'all')).toBe('all');
    expect(choiceAmong(stores(STOCK_STORES_MAX + 1), 'all')).toBeUndefined();
  });

  it('is offered once there is a second store to see, and while it is chosen', () => {
    expect([offersAllStores(undefined, 1), offersAllStores(undefined, 2), offersAllStores('all', 1)]).toEqual([
      false,
      true,
      true,
    ]);
  });
});
