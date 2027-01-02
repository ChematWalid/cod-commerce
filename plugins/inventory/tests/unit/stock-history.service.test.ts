import { STOCK_REASONS, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { StockHistoryService } from '../../application/stock-history.service';
import { entryKindOf } from '../../domain/entry-kind';
import type { HistoryEntry } from '../../domain/ports/stock-reads.port';

const SCOPE = { businessId: toBusinessId('7') };
const SENT: HistoryEntry = {
  id: '1',
  recordedAt: new Date(1),
  storeId: '5',
  productId: '8',
  variantId: '41',
  packagingId: null,
  itemName: 'Shirt',
  itemSku: 'S-1',
  reason: 'order_dispatched',
  bucket: 'shelf',
  direction: 'out',
  quantity: 2,
  unitCost: 900,
  shelfCounts: null,
  correctedUnits: null,
  isAlreadyPaid: false,
  previousUnitCost: null,
  note: null,
  actorId: 3,
  codOrderId: '70',
  orderNumber: '1001',
  parcelId: '80',
  returnId: null,
  locationId: null,
  closedLocationId: null,
  transferId: null,
  countedShipments: null,
};
const PLACE = { kind: 'warehouse', wilayaCode: null, address: null, shipsFromHere: true, closedAt: null } as const;
const DEPOT = { ...PLACE, id: '1', name: 'Depot', holdsRest: true, isDefault: true, isOpen: true };
const SHOP = { ...PLACE, id: '2', name: 'Shop', holdsRest: false, isDefault: false, isOpen: true };
const entryOf = (id: string, more: Partial<HistoryEntry> = {}): HistoryEntry => ({
  ...SENT,
  id,
  recordedAt: new Date(Number(id)),
  ...more,
});

const pageOf = (
  entries: readonly HistoryEntry[],
  { visible = ['70'], priced = ['5'], limit = 50, placed = ['5'], locations = [DEPOT, SHOP] } = {},
  correctedUnits: ReadonlyMap<string, number> = new Map(),
) =>
  new StockHistoryService({
    entries: { correctedUnitsOf: () => Promise.resolve(correctedUnits) },
    history: {
      newestFirst: (_scope, _filter, page) => Promise.resolve(entries.slice(0, page.limit)),
      sidesOf: (_scope, asked) =>
        Promise.resolve(entries.filter(({ transferId }) => asked.some((each) => each.transferId === transferId))),
    },
    locations: { ofStore: () => Promise.resolve(locations) },
    orders: { numbersOf: (_scope, ids) => Promise.resolve(new Map(ids.map((id) => [id, `10${id}`]))) },
    visibleOrders: { among: () => Promise.resolve(new Set(visible)) },
    members: { namesOf: () => Promise.resolve(new Map([[3, 'Amina B']])) },
  }).page(
    SCOPE,
    {
      ...{ storeIds: ['5'], pricedStoreIds: new Set(priced), placedStoreIds: new Set(placed) },
      packagingStoreIds: new Set(),
    },
    {},
    { limit },
  );

describe('what an entry of the stock history says', () => {
  it.each([
    ['a corrected entry that left the shelf alone', 'entry_corrected', 'shelf-unchanged'],
    ['a price change', 'price_change', 'price'],
    ['a first count of 0', 'received', 'counted-none'],
    ['a count that agrees with the books, or a start again at 0', 'stock_count', 'counted'],
    ['a correction that changes nothing', 'correction', 'counted'],
    ['a reversed return that left a later count alone', 'return_reversed', 'counted-since'],
    ['a loss that left a later count alone', 'parcel_lost', 'counted-since'],
    ['a found parcel that left a later count alone', 'parcel_lost_reversed', 'counted-since'],
  ] as const)('%s moves no units and says so', async (_case, reason, kind) => {
    const { items } = await pageOf([entryOf('1', { reason, direction: 'none', quantity: 0 })]);

    expect(items).toEqual([expect.objectContaining({ kind, quantity: null })]);
  });

  it('is units for every reason that moves or misses some', () => {
    const kinds = STOCK_REASONS.map((reason) =>
      entryKindOf({ reason, bucket: 'carrier', direction: 'none', quantity: 1 }),
    );

    expect(new Set(kinds)).toEqual(new Set(['units']));
  });
});

describe('a page of the stock history', () => {
  it('names the member and links the order', async () => {
    const { items, pageInfo } = await pageOf([entryOf('1')]);

    expect(items).toEqual([
      expect.objectContaining({
        member: { id: '3', name: 'Amina B' },
        order: { id: '70', orderNumber: '1001', parcelId: '80', returnId: null },
        price: 900,
        previousPrice: null,
        isAlreadyPaid: false,
      }),
    ]);
    expect(pageInfo.hasNextPage).toBe(false);
  });

  it('leaves out an order the member may not see, and prices without the key', async () => {
    const answer = await pageOf([entryOf('1')], { visible: [], priced: [] });

    expect(answer.items[0]?.order).toBeNull();
    expect(JSON.stringify(answer)).not.toMatch(/900|1001|"70"|"80"|rice|lreadyPaid/u);
  });

  it('says what a count was told of units in doubt, without the order a member may not see', async () => {
    const countedShipments = [
      { codOrderId: '70', units: 2, isCounted: true },
      { codOrderId: '71', units: 1, isCounted: false },
    ];

    const { items } = await pageOf([entryOf('1', { codOrderId: null, countedShipments }), entryOf('2')]);

    expect(items.map((item) => item.countedShipments)).toEqual([
      [
        { order: { id: '70', orderNumber: '1070' }, units: 2, isCounted: true },
        { order: null, units: 1, isCounted: false },
      ],
      undefined,
    ]);
  });

  it('goes on from its last entry', async () => {
    const { items, pageInfo } = await pageOf([entryOf('3'), entryOf('2'), entryOf('1')], { limit: 2 });

    expect(items.map(({ id }) => id)).toEqual(['3', '2']);
    expect(pageInfo).toMatchObject({ endCursor: '1970-01-01T00:00:00.002Z_2', hasNextPage: true });
  });
});

describe('what stands of a stock entry in the history', () => {
  const entry = { reason: 'received', direction: 'in', quantity: 100, locationId: '1', shelfCounts: 0 } as const;

  it('is the units it was entered with and every correction since', async () => {
    const { items } = await pageOf([entryOf('2', entry), entryOf('1', entry)], {}, new Map([['1', -90]]));

    expect(items.map(({ quantity, arrivedUnits }) => [quantity, arrivedUnits])).toEqual([
      [100, 100],
      [100, 10],
    ]);
  });

  it('is told of a correction as what changed in the purchase, also when no unit moved', async () => {
    const correction = { reason: 'entry_corrected', direction: 'none', quantity: 0, correctedUnits: -90 } as const;

    const { items } = await pageOf([entryOf('1', correction)]);

    expect(items[0]).toMatchObject({ quantity: null, correctedUnits: -90 });
    expect(items[0]).not.toHaveProperty('arrivedUnits');
  });

  it.each([
    ['an entry from before the counts were kept', { ...entry, shelfCounts: null }],
    ['a packaging', { ...entry, shelfCounts: null, variantId: null, itemSku: null, packagingId: '9' }],
    ['another movement', { reason: 'correction' }],
  ] as const)('is not said of %s', async (_case, change) => {
    const { items } = await pageOf([entryOf('1', change)]);

    expect(items[0]).not.toHaveProperty('arrivedUnits');
    expect(items[0]).not.toHaveProperty('correctedUnits');
  });
});

describe('units moved to another option, in the history', () => {
  const moved = { reason: 'moved_to_option', transferId: '901', codOrderId: null, locationId: '1' } as const;

  it('name the other option on each side, and one location without a way between two', async () => {
    const { items } = await pageOf([
      entryOf('2', { ...moved, direction: 'in', variantId: '42', itemName: 'Shirt - M' }),
      entryOf('1', { ...moved, direction: 'out', itemName: 'Shirt' }),
    ]);

    expect(items.map(({ otherOption, location }) => [otherOption, location])).toEqual([
      ['Shirt', { name: 'Depot', transfer: null, closed: null }],
      ['Shirt - M', { name: 'Depot', transfer: null, closed: null }],
    ]);
  });
});

describe('where an entry of the stock history happened', () => {
  const moved = { reason: 'transfer', transferId: '900', codOrderId: null } as const;
  const sides = [
    entryOf('2', { ...moved, direction: 'in', locationId: '2' }),
    entryOf('1', { ...moved, direction: 'out', locationId: '1' }),
  ];

  it('names both locations of a transfer, on each of its two entries', async () => {
    const { items } = await pageOf(sides);

    expect(items.map(({ location }) => location)).toEqual([
      { name: 'Shop', transfer: { from: 'Depot', to: 'Shop' }, closed: null },
      { name: 'Depot', transfer: { from: 'Depot', to: 'Shop' }, closed: null },
    ]);
  });

  it('names the closed location units could not go back to', async () => {
    const { items } = await pageOf([entryOf('1', { locationId: '1', closedLocationId: '2' })]);

    expect(items[0]?.location).toEqual({ name: 'Depot', transfer: null, closed: 'Shop' });
  });

  it.each([
    ['a member who may not see locations', { placed: [] }],
    ['a store with one location', { locations: [DEPOT] }],
  ])('is not said to %s', async (_case, options) => {
    const { items } = await pageOf([entryOf('1', { locationId: '1' })], options);

    expect(items[0]).not.toHaveProperty('location');
  });
});
