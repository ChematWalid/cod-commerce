import { goodsCostSql, stockLostSql } from '@cod/plugin-inventory';
import { soldGoodsSql } from '@cod/plugin-order-intake';
import { describe, expect, it } from 'vitest';
import { profitLinesSql } from '../../infrastructure/profit-lines.sql';

const PARAMETERS = { business: ':business', from: ':from', before: ':before' };

describe('the one list of amounts', () => {
  it.each([
    ['what buyers paid', soldGoodsSql],
    ['what the goods cost', goodsCostSql],
    ['stock lost or given away', stockLostSql],
  ])('holds %s exactly once', (_, linesSql) => {
    expect(profitLinesSql(PARAMETERS).split(linesSql(PARAMETERS))).toHaveLength(2);
  });
});
