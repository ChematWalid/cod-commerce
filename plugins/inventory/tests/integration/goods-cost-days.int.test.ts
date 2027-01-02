import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { sqlOf } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { goodsCostSql } from '../../index';
import { BEFORE, BUSINESS, FROM, type GoodsOrder, orderGoodsRows, OTHER_STORE, STORE } from '../fakes/order-goods-rows';
import { orderStockSuite } from './order-stock-kit';

const suite = orderStockSuite(860);
const SQL = goodsCostSql({ business: '$1', from: '$2', before: '$3' });
const SHIRT = '7';
const HALF_PAST_ELEVEN = '2026-12-10T23:30:00.000Z';
const ONE_MS_EARLIER = '2026-12-31T23:59:59.999Z';

interface CostRow {
  readonly storeId: string;
  readonly codOrderId: string;
  readonly returnId: string | null;
  readonly line: string;
  readonly day: string;
  readonly amount: string;
}

const order = (change: Partial<GoodsOrder> = {}): GoodsOrder => ({
  ...{ lines: [{ variantId: SHIRT, quantity: 1 }], end: 'delivered', costs: { [SHIRT]: 800 } },
  ...change,
});
const keptAt = (endedAt: string): GoodsOrder => order({ endedAt });
const lostAt = (endedAt: string): GoodsOrder => order({ end: 'lost', endedAt });
const backAt = (processedAt: string): GoodsOrder =>
  order({
    end: 'returned',
    returns: [
      { kind: 'undelivered', processedAt, units: [{ line: 1, quantity: 1 }], went: { [SHIRT]: { damaged: 1 } } },
    ],
  });
const CAUSES = [
  ['goods a buyer kept', keptAt, 'goods-cost'],
  ['goods of a return', backAt, 'goods-lost'],
  ['goods of a lost parcel', lostAt, 'goods-lost'],
] as const;

describe('the day and the store of what goods cost', { timeout: TEST_TIMEOUT_MS }, () => {
  const rowsOf = (...orders: readonly GoodsOrder[]): Promise<CostRow[]> =>
    overRows(sqlOf(suite.app))<CostRow>(SQL, [BUSINESS, FROM, BEFORE], orderGoodsRows(orders));
  const daysOf = async (one: GoodsOrder) => (await rowsOf(one)).map(({ line, day, amount }) => [line, day, amount]);

  it.each(CAUSES)('%s count from the first instant of a range up to its end', async (_case, at, line) => {
    expect(await daysOf(at(FROM))).toEqual([[line, '2026-12-01', '-800']]);
    expect(await daysOf(at(ONE_MS_EARLIER))).toEqual([[line, '2027-01-01', '-800']]);
    expect(await daysOf(at(BEFORE))).toEqual([]);
  });

  it.each(CAUSES)('%s at half past eleven at night in UTC count on the next day', async (_case, at, line) => {
    expect(await daysOf(at(HALF_PAST_ELEVEN))).toEqual([[line, '2026-12-11', '-800']]);
  });

  it.each([
    ['delivered, on the day of its delivery', 'delivered', '2026-12-10'],
    ['marked Delivered by hand, on the day it was marked', 'marked-delivered', '2026-12-12'],
  ] as const)('an order %s', async (_case, end, day) => {
    expect(await daysOf(order({ end }))).toEqual([['goods-cost', day, '-800']]);
  });

  it('an exchange that collects nothing still costs its goods', async () => {
    const paidByCredit = order({ cash: { total: 2_000, exchangeCredit: 2_000 } });

    expect(await daysOf(paidByCredit)).toEqual([['goods-cost', '2026-12-10', '-800']]);
  });

  it('a parcel that came back costs no goods, also when the buyer paid something', async () => {
    expect(await daysOf(order({ end: 'returned', cash: { total: 2_000, returnedCash: 500 } }))).toEqual([]);
  });

  it('every row names the store of its order', async () => {
    const at = '2026-12-10T10:00:00.000Z';
    const unrecorded = order({ end: 'lost', hasNoMoves: true, hasNoGoodsOut: true });
    const ofOneStore = [keptAt(at), backAt(at), lostAt(at), unrecorded];
    const inOther = ofOneStore.map((one) => ({ ...one, storeId: OTHER_STORE }));

    const rows = await rowsOf(...ofOneStore, ...inOther);

    const stores = rows
      .map(({ codOrderId, storeId }): [number, string] => [Number(codOrderId), storeId])
      .sort(([left], [right]) => left - right);
    expect(stores).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((id) => [id, id > 4 ? OTHER_STORE : STORE]));
  });
});
