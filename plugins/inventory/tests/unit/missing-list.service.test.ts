import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { MissingListService, type MissingQuery } from '../../application/missing-list.service';
import type { MissingRow, MissingTotal } from '../../domain/ports/missing-list.port';

const SCOPE = { businessId: toBusinessId('7') };
const YALIDINE = { carrierAccountId: '77', carrierAccountName: 'Yalidine' };
const NO_CARRIER = { carrierAccountId: null, carrierAccountName: null };
const rowOf = (id: string, more: Partial<MissingRow> = {}): MissingRow => ({
  ...{ id, storeId: '5', productId: '8', variantId: '41', title: 'Shirt', name: 'Red', sku: 'S-1' },
  ...{ units: 3, unitCost: 900, since: new Date(Number(id)), ...YALIDINE },
  ...{ codOrderId: '70', orderNumber: '1001', returnId: '80', parcelId: '90', trackingNumber: 'yal-1' },
  ...more,
});
const TOTALS: readonly MissingTotal[] = [
  { ...YALIDINE, units: 3, value: 2700n, unitsWithoutPrice: 0 },
  { ...NO_CARRIER, units: 1, value: 0n, unitsWithoutPrice: 1 },
];

const STORES = {
  storeNames: new Map([
    ['5', 'Main'],
    ['6', 'Old'],
  ]),
  archivedStoreIds: new Set(['6']),
  changeableStoreIds: new Set(['6']),
};

function listing(rows: readonly MissingRow[], { visible = ['70'], priced = ['5', '6'] } = {}) {
  const asked: unknown[] = [];
  const service = new MissingListService({
    missing: {
      longestFirst: (_scope, filter, { limit }) => {
        asked.push(filter);
        return Promise.resolve(rows.slice(0, limit));
      },
      totalsOf: (_scope, filter) => {
        asked.push(filter);
        return Promise.resolve(TOTALS);
      },
    },
    visibleOrders: { among: () => Promise.resolve(new Set(visible)) },
  });
  const page = (query: Partial<MissingQuery> = {}, limit = 50) =>
    service.page(
      SCOPE,
      { storeIds: ['5', '6'], storeCount: 2, pricedStoreIds: new Set(priced), ...STORES },
      { kind: 'missing', ...query },
      { limit },
    );
  return { page, asked };
}

describe('the page of missing units', () => {
  it('marks those of an archived store, and says where the member may settle', async () => {
    const { items } = await listing([rowOf('1', { storeId: '6' })]).page();

    expect(items).toMatchObject([{ storeId: '6', storeName: 'Old', isStoreArchived: true, maySettle: true }]);
  });

  it('says whose they are, where they went missing and what they cost', async () => {
    const { totals, items } = await listing([rowOf('1'), rowOf('2', { ...NO_CARRIER, unitCost: null })]).page();

    const store = { storeId: '5', storeName: 'Main', isStoreArchived: false, maySettle: false };
    const goods = { ...store, productId: '8', variantId: '41', title: 'Shirt', name: 'Red', sku: 'S-1', units: 3 };
    const order = { id: '70', orderNumber: '1001', returnId: '80', parcelId: '90', trackingNumber: 'yal-1' };
    const account = { id: '77', name: 'Yalidine' };
    expect(items).toEqual([
      { id: '1', ...goods, since: '1970-01-01T00:00:00.001Z', carrierAccount: account, order, value: '2700' },
      { id: '2', ...goods, since: '1970-01-01T00:00:00.002Z', carrierAccount: null, order, value: null },
    ]);
    expect(totals).toEqual([
      { carrierAccount: account, units: 3, value: '2700', unitsWithoutPrice: 0 },
      { carrierAccount: null, units: 1, value: '0', unitsWithoutPrice: 1 },
    ]);
  });

  it('shows no value of a store without the key, and no total that would count one', async () => {
    const { totals, items } = await listing([rowOf('1'), rowOf('2', { storeId: '6' })], { priced: ['6'] }).page();

    expect(items.map((item) => 'value' in item)).toEqual([false, true]);
    expect(JSON.stringify(totals)).not.toMatch(/value|rice/u);
  });

  it('names no order, return or parcel the member may not see', async () => {
    const { items } = await listing([rowOf('1')], { visible: [] }).page();

    expect(items[0]?.order).toBeNull();
    expect(JSON.stringify(items)).not.toMatch(/1001|yal-1|"70"|"80"|"90"/u);
  });

  it('totals every carrier account though the rows are of one', async () => {
    const { page, asked } = listing([rowOf('1')]);

    await page({ kind: 'written-off', carrierAccountId: '77' });

    const stores = { storeIds: ['5', '6'], kind: 'written-off' };
    expect(asked).toEqual([{ ...stores, carrierAccountId: '77' }, stores]);
  });

  it('goes on from its last row', async () => {
    const { items, pageInfo } = await listing([rowOf('1'), rowOf('2'), rowOf('3')]).page({}, 2);

    expect(items.map(({ id }) => id)).toEqual(['1', '2']);
    expect(pageInfo).toMatchObject({ endCursor: '1970-01-01T00:00:00.002Z_2', hasNextPage: true });
  });
});
