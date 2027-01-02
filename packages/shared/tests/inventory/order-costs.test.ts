import { describe, expect, it } from 'vitest';
import { fillOrderCostsBodySchema, missingCostsQuerySchema } from '../../src/index';

describe('what lacks a buy price', () => {
  it('are asked for by store, 50 products a page', () => {
    expect(missingCostsQuerySchema.parse({ storeIds: '11,12', after: '41' })).toEqual({
      ...{ storeIds: ['11', '12'], after: '41', limit: 50 },
    });
    expect(missingCostsQuerySchema.safeParse({ after: '41', before: '42' }).success).toBe(false);
  });

  it.each([
    ['the days of a report', { from: '2026-12-01', to: '2026-12-31' }, true],
    ['days without an end', { from: '2026-12-01' }, false],
    ['days without a start', { to: '2026-12-31' }, false],
    ['days that end before they start', { from: '2026-12-31', to: '2026-12-01' }, false],
  ])('are asked for by %s', (_case, days, isTaken) => {
    expect(missingCostsQuerySchema.safeParse(days).success).toBe(isTaken);
  });

  it.each([
    ['the price of the orders seen', {}, true],
    ['goods that cost nothing', { unitCost: 0 }, true],
    ['part of a dinar', { unitCost: 9.5 }, false],
    ['a price below 0', { unitCost: -1 }, false],
    ['no order at all', { seen: 0 }, false],
    ['no count the member saw', { seen: undefined }, false],
    ['a field nobody offers', { orderId: '7' }, false],
  ])('take %s: %j', (_case, change, isTaken) => {
    const body = { variantId: '41', unitCost: 900, seen: 2, ...change };

    expect(fillOrderCostsBodySchema.safeParse(body).success).toBe(isTaken);
  });

  it('take a price for a variant or for packaging, in a store or the open one, never for both at once', () => {
    const price = { unitCost: 900, seen: 2 };
    const isTaken = (target: object) => fillOrderCostsBodySchema.safeParse({ ...target, ...price }).success;

    expect([
      isTaken({ packagingId: '51' }),
      isTaken({ packagingId: '51', storeId: '11' }),
      isTaken({ variantId: '41', packagingId: '51' }),
      isTaken({}),
    ]).toEqual([true, true, false, false]);
  });
});
