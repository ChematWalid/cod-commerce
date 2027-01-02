import { describe, expect, it } from 'vitest';
import { profitRangeQuerySchema } from '../../src/index';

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
    ['a text', { from: 'yesterday', to: '2026-03-01' }],
    ['no end', { from: '2026-12-31' }],
    ['a store that is no id', { from: '2026-12-31', to: '2026-12-31', storeId: 'mine' }],
    ['a business', { from: '2026-12-31', to: '2026-12-31', businessId: '7' }],
  ])('refuse %s', (_, query) => {
    expect(isTaken(query)).toBe(false);
  });
});
