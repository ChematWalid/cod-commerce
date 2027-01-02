import { describe, expect, it } from 'vitest';
import { COLLECTION_DIFFERENCES, PROFIT_LINES, profitRowSql } from '../../src/index';

describe('the lines of the profit report', () => {
  it('stand in the order of the report, each in its group', () => {
    expect(PROFIT_LINES.map(({ key, group }) => [key, group])).toEqual([
      ['goods', 'collected'],
      ['goods-cost', 'goods'],
      ['goods-lost', 'goods'],
      ['stock-lost', 'goods'],
      ['packaging-used', 'goods'],
      ['delivery-charged', 'delivery'],
      ['carrier-delivery-fees', 'delivery'],
      ['return-fees', 'returns'],
      ['refunds', 'returns'],
      ['unpaid-cash', 'carriers'],
      ['compensation', 'carriers'],
      ['ad-spend', 'ads'],
      ['expenses', 'expenses'],
    ]);
  });

  it('hold every line a difference of a collection is counted on', () => {
    const named = Object.values(COLLECTION_DIFFERENCES).flatMap(({ profitLine }) => profitLine ?? []);

    expect(PROFIT_LINES.map(({ key }) => key)).toEqual(expect.arrayContaining(named));
  });
});

describe('a profit row', () => {
  const columnsOf = (sql: string): string[] => [...sql.matchAll(/ AS "?(\w+)"?/gu)].map(([, name]) => name ?? '');

  it('has the same columns whatever its owner can tell', () => {
    const own = { storeId: 's', day: 'd', amount: 'a' } as const;
    const bare = profitRowSql({ line: 'expenses', ...own });
    const whole = profitRowSql({
      ...{ line: 'goods', ...own, codOrderId: 'o', itemId: 'i', returnId: 'r' },
      ...{ productId: 'p', packagingId: 'b', adId: 'a', splitBy: 'ordered', detail: 'c', isUnknown: 'u' },
    });

    expect(columnsOf(bare)).toEqual([
      ...['storeId', 'codOrderId', 'itemId', 'returnId', 'productId', 'packagingId', 'adId', 'line', 'day', 'amount'],
      ...['splitBy', 'detail', 'isUnknown'],
    ]);
    expect(columnsOf(whole)).toEqual(columnsOf(bare));
  });
});
