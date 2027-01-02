import { describe, expect, it } from 'vitest';
import {
  adSpendBodySchema,
  bookedDaysQuerySchema,
  exchangeRateBodySchema,
  expenseChangeBodySchema,
  expenseEntriesQuerySchema,
  expenseStopBodySchema,
  isReportRange,
  ledgerQuerySchema,
  newExpenseBodySchema,
  openingBalanceBodySchema,
  productProfitsQuerySchema,
  profitChangesQuerySchema,
  profitRangeQuerySchema,
  salariesQuerySchema,
  wilayaProfitsQuerySchema,
} from '../../src';

const once = { idempotencyKey: '5f0c7a52-6a51-4a0e-9a8e-3f1f0a0d9b11' };
const spend = { platform: 'meta', currency: 'DZD', amount: 5, ...once };
const cost = { schedule: 'once', category: 'rent', name: 'Rent', amount: 5, ...once };
const opening = { deliveryAgentId: '1', heldKey: 'key', note: 'agreed', ...once };

interface ReadsADay {
  readonly safeParse: (value: unknown) => { readonly success: boolean };
}

const DAYS: readonly (readonly [string, ReadsADay, (day: string) => object])[] = [
  ['the start of a cost', newExpenseBodySchema, (startsOn) => ({ ...cost, startsOn })],
  ['a new amount of a cost', expenseChangeBodySchema, (validFrom) => ({ amount: 5, validFrom, ...once })],
  ['the end of a cost', expenseStopBodySchema, (endsOn) => ({ endsOn, ...once })],
  ['ad spend', adSpendBodySchema, (spentOn) => ({ ...spend, spentOn })],
  ['an exchange rate', exchangeRateBodySchema, (validFrom) => ({ currency: 'USD', dzdPer100: 5, validFrom, ...once })],
  ['the list of ad spend', bookedDaysQuerySchema, (from) => ({ from })],
  ['the list of recorded costs', expenseEntriesQuerySchema, (to) => ({ to })],
  ['the salaries of a month', salariesQuerySchema, (day) => ({ month: day.slice(0, 7) })],
  ['the ledger', ledgerQuerySchema, (from) => ({ from })],
  ['an opening balance', openingBalanceBodySchema, (deliveredBefore) => ({ ...opening, deliveredBefore })],
  ['the report', profitRangeQuerySchema, (day) => ({ from: day, to: day })],
  ['its changes', profitChangesQuerySchema, (day) => ({ from: day, to: day })],
  ['the products', productProfitsQuerySchema, (day) => ({ from: day, to: day })],
  ['the wilayas', wilayaProfitsQuerySchema, (day) => ({ from: day, to: day })],
];

describe.each(DAYS)('the day of %s', (_what, schema, naming) => {
  it('is one of year 2000 or later', () => {
    const days = ['0000-01-01', '0026-01-02', '1999-12-31', '2000-01-01', '2027-01-02'];

    expect(days.map((day) => schema.safeParse(naming(day)).success)).toEqual([false, false, false, true, true]);
  });
});

it('a page knows that a range before year 2000 is none', () => {
  expect(isReportRange({ from: '1999-12-31', to: '2000-01-01' })).toBe(false);
});
