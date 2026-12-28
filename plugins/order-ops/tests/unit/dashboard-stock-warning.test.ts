import { STOCK_WARNINGS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { valueNamerOf } from '../../dashboard/model/filter-value-names';
import { filterChipsOf } from '../../dashboard/model/order-filters';
import { warningsToAskAbout, warningTextOf } from '../../dashboard/model/pre-confirm';
import { stockTextIdOf } from '../../dashboard/order-detail/model/line-stock';

const text = (id: string) => `T(${id})`;
const warning = { checkId: 'stock', message: STOCK_WARNINGS.SHORT, lines: ['Shawl'] };

describe('the stock warning before a confirm', () => {
  it('says what is short and what happens if the order is confirmed', () => {
    const short = warningTextOf(warning, text);
    const sellsOn = warningTextOf({ ...warning, message: STOCK_WARNINGS.SHORT_BUT_SELLS_ON }, text);

    expect(short).toEqual({ what: 'T(order-ops.warn-stock-short)', ifConfirmed: 'T(order-ops.warn-stock-short-then)' });
    expect(sellsOn.ifConfirmed).toBe('T(order-ops.warn-stock-sells-on-then)');
  });

  it("shows another check's own sentence", () => {
    expect(warningTextOf({ ...warning, message: 'Old price' }, text)).toEqual({ what: 'Old price', ifConfirmed: null });
  });

  it('asks nothing when the confirm would be refused anyway', () => {
    const blocked = { checkId: 'other', reason: 'no' };

    expect(warningsToAskAbout({ warnings: [warning] })).toEqual([warning]);
    expect(warningsToAskAbout({ warnings: [warning], blocked })).toEqual([]);
  });
});

describe('the stock of a line', () => {
  it.each([
    [{ isShort: false, available: 9 }, 'order-ops.line-stock-enough-count'],
    [{ isShort: true, available: 0 }, 'order-ops.line-stock-short-count'],
    [{ isShort: false }, 'order-ops.line-stock-enough'],
    [{ isShort: true }, 'order-ops.line-stock-short'],
  ])('%o reads %s', (stock, id) => {
    expect(stockTextIdOf({ variantId: '7', ...stock })).toBe(id);
  });
});

describe('the stock filter', () => {
  it('has a chip in words', () => {
    const nameOf = valueNamerOf({
      text,
      customStatuses: new Map(),
      wilayas: new Map(),
      offers: undefined,
      members: undefined,
      productTitle: undefined,
    });

    expect(filterChipsOf({ stock: 'short' }, nameOf)).toEqual([
      { id: 'stock', labelId: 'order-ops.filter-stock', value: 'T(order-ops.stock-short)', fields: ['stock'] },
    ]);
  });
});
