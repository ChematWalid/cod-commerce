import { costLinesSql, financeLinesSql } from '@cod/plugin-finance';
import { goodsCostSql, packagingCostSql, stockLostSql } from '@cod/plugin-inventory';
import { soldGoodsSql } from '@cod/plugin-order-intake';
import { describe, expect, it } from 'vitest';
import { allottedAmountsSql } from '../../infrastructure/allotted-amounts.sql';
import { profitLinesSql } from '../../infrastructure/profit-lines.sql';

const PARAMETERS = { business: ':business', from: ':from', before: ':before' };

describe('the one list of amounts', () => {
  it.each([
    ['what buyers paid', soldGoodsSql],
    ['what the goods cost', goodsCostSql],
    ['stock lost or given away', stockLostSql],
    ['packaging used for good', packagingCostSql],
    ['what carriers and buyers were paid or kept', financeLinesSql],
    ['what was spent', costLinesSql],
  ])('holds %s exactly once', (_, linesSql) => {
    expect(profitLinesSql(PARAMETERS).split(linesSql(PARAMETERS))).toHaveLength(2);
  });

  it('is the one the views of products, wilayas and ads share out', () => {
    const parameters = { ...PARAMETERS, store: ':store' };

    expect(allottedAmountsSql(parameters).split(profitLinesSql(parameters))).toHaveLength(2);
  });
});
