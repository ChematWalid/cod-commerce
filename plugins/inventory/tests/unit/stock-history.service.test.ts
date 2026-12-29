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
  itemName: 'Shirt',
  itemSku: 'S-1',
  reason: 'order_dispatched',
  bucket: 'shelf',
  direction: 'out',
  quantity: 2,
  unitCost: 900,
  isAlreadyPaid: false,
  previousUnitCost: null,
  note: null,
  actorId: 3,
  codOrderId: '70',
  orderNumber: '1001',
  parcelId: '80',
  returnId: null,
};
const entryOf = (id: string, more: Partial<HistoryEntry> = {}): HistoryEntry => ({
  ...SENT,
  id,
  recordedAt: new Date(Number(id)),
  ...more,
});

const pageOf = (entries: readonly HistoryEntry[], { visible = ['70'], priced = ['5'], limit = 50 } = {}) =>
  new StockHistoryService({
    history: { newestFirst: (_scope, _filter, page) => Promise.resolve(entries.slice(0, page.limit)) },
    visibleOrders: { among: () => Promise.resolve(new Set(visible)) },
    members: { namesOf: () => Promise.resolve(new Map([[3, 'Amina B']])) },
  }).page(SCOPE, { storeIds: ['5'], pricedStoreIds: new Set(priced) }, {}, { limit });

describe('what an entry of the stock history says', () => {
  it.each([
    ['a price change', 'price_change', 'price'],
    ['a first count of 0', 'received', 'counted-none'],
    ['counting again from 0', 'stock_count', 'counted-none'],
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

  it('goes on from its last entry', async () => {
    const { items, pageInfo } = await pageOf([entryOf('3'), entryOf('2'), entryOf('1')], { limit: 2 });

    expect(items.map(({ id }) => id)).toEqual(['3', '2']);
    expect(pageInfo).toMatchObject({ endCursor: '1970-01-01T00:00:00.002Z_2', hasNextPage: true });
  });
});
