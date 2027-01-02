import { describe, expect, it } from 'vitest';
import { profitRangeQuerySchema, reportDaysOf } from '../../src/index';

const isTaken = (query: object): boolean => profitRangeQuerySchema.safeParse(query).success;

describe('the days a profit report is asked for', () => {
  it.each([
    ['one day', { from: '2026-12-31', to: '2026-12-31' }],
    ['366 days', { from: '2027-01-01', to: '2028-01-01' }],
    ['one store', { from: '2026-12-01', to: '2026-12-31', storeId: '7' }],
  ])('take %s', (_, query) => {
    expect(isTaken(query)).toBe(true);
  });

  it.each([
    ['367 days', { from: '2027-01-01', to: '2028-01-02' }],
    ['an end before the start', { from: '2026-12-31', to: '2026-12-30' }],
    ['a day that does not exist', { from: '2026-02-30', to: '2026-03-01' }],
    ['the last day a date can name', { from: '9999-12-31', to: '9999-12-31' }],
    ['a text', { from: 'yesterday', to: '2026-03-01' }],
    ['no end', { from: '2026-12-31' }],
    ['a store that is no id', { from: '2026-12-31', to: '2026-12-31', storeId: 'mine' }],
    ['a business', { from: '2026-12-31', to: '2026-12-31', businessId: '7' }],
  ])('refuse %s', (_, query) => {
    expect(isTaken(query)).toBe(false);
  });
});

describe('the days of a range', () => {
  it('are all in it, from the first to the last, across a year and a leap day', () => {
    expect(reportDaysOf({ from: '2026-12-31', to: '2026-12-31' })).toEqual(['2026-12-31']);
    expect(reportDaysOf({ from: '2026-12-31', to: '2027-01-02' })).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
    expect(reportDaysOf({ from: '2028-02-28', to: '2028-03-01' })).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
  });

  it('end, also at the last day a date can name', () => {
    expect(reportDaysOf({ from: '9999-12-30', to: '9999-12-31' })).toEqual(['9999-12-30', '9999-12-31']);
  });
});
