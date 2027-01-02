import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { overRows, sameNumbers } from '../../../order-intake/tests/integration/given-rows-kit';
import { sqlOf } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { goodsCostSql } from '../../index';
import { GoodsHistory } from '../fakes/goods-history';
import { BEFORE, BUSINESS, FROM, orderGoodsRows } from '../fakes/order-goods-rows';
import { orderStockSuite } from './order-stock-kit';

const suite = orderStockSuite(884);
const SQL = goodsCostSql({ business: '$1', from: '$2', before: '$3' });
const HISTORIES = 500;

describe('each unit costs once, over random histories', { timeout: TEST_TIMEOUT_MS }, () => {
  const costsOf = async (histories: readonly GoodsHistory[]): Promise<number[]> => {
    const given = orderGoodsRows(histories.map((history) => history.rows()));
    const rows = await overRows(sqlOf(suite.app))<{ codOrderId: string; amount: string }>(
      SQL,
      [BUSINESS, FROM, BEFORE],
      given,
    );
    const costs = new Map<string, number>();
    for (const { codOrderId, amount } of rows) costs.set(codOrderId, (costs.get(codOrderId) ?? 0) - Number(amount));
    return histories.map((_history, index) => costs.get(String(index + 1)) ?? 0);
  };

  it('whatever was delivered, accepted in part, returned, settled, undone, corrected, cancelled or lost', async () => {
    const upTo = sameNumbers(6_406);
    const histories = Array.from({ length: HISTORIES }, () => new GoodsHistory(upTo).lived());

    const expected = histories.map((history) => history.goneForGood());

    expect(new Set(histories.flatMap((history) => [...history.seen])).size).toBe(GoodsHistory.EVENTS);
    expect(await costsOf(histories)).toEqual(expected);
  });
});
