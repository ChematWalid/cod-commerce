import { STOCK_WARNINGS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { bulkSummaryOf } from '../../dashboard/model/bulk-status';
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

  it('does not ask only because the stock could not be checked, and says so without a consequence', () => {
    const unchecked = { checkId: 'stock', message: STOCK_WARNINGS.NOT_CHECKED, lines: [] };

    expect(warningsToAskAbout({ warnings: [unchecked] })).toEqual([]);
    expect(warningTextOf(unchecked, text)).toEqual({
      what: 'T(order-ops.warn-stock-not-checked)',
      ifConfirmed: null,
    });
  });

  it('asks nothing when the confirm would be refused anyway', () => {
    const blocked = { checkId: 'other', reason: 'no' };

    expect(warningsToAskAbout({ warnings: [warning] })).toEqual([warning]);
    expect(warningsToAskAbout({ warnings: [warning], blocked })).toEqual([]);
  });
});

describe('what a bulk confirm says of the stock', () => {
  it('names the confirmed orders that are short and those nobody could check', () => {
    const stock = (message: string) => [{ checkId: 'stock', message, lines: [] }];

    const { warned } = bulkSummaryOf([
      { id: '1', ok: true },
      { id: '2', ok: true, warnings: stock(STOCK_WARNINGS.SHORT) },
      { id: '3', ok: true, warnings: stock(STOCK_WARNINGS.NOT_CHECKED) },
      { id: '4', ok: true, warnings: stock(STOCK_WARNINGS.SHORT_BUT_SELLS_ON) },
    ]);

    expect(warned).toEqual([
      { titleId: 'order-ops.bulk-confirmed-short', ids: ['2', '4'] },
      { titleId: 'order-ops.bulk-confirmed-unchecked', ids: ['3'] },
    ]);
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

describe('the stock and parcel filters', () => {
  it('have a chip in words', () => {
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
    expect(filterChipsOf({ parcel: 'in-doubt' }, nameOf)).toEqual([
      {
        id: 'parcel',
        labelId: 'order-ops.filter-parcel',
        value: 'T(order-ops.parcel-filter-in-doubt)',
        fields: ['parcel'],
      },
    ]);
  });
});
