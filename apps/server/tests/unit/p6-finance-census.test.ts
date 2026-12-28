import { FinancePlugin } from '@cod/plugin-finance';
import { describe, expect, it } from 'vitest';
import { FINANCE_TABLE_COUNTS } from '../isolation/finance-tables';
import { tablesOf } from '../isolation/plugin-census';

describe('the finance isolation tables', () => {
  it('counts every table the finance plugin registers', () => {
    expect(Object.keys(FINANCE_TABLE_COUNTS).sort()).toEqual(tablesOf(FinancePlugin).sort());
  });
});
