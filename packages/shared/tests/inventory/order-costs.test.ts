import { describe, expect, it } from 'vitest';
import { fillOrderCostsBodySchema, missingCostsQuerySchema } from '../../src/index';

describe('the orders without a buy price', () => {
  it('are asked for by store, 50 products a page', () => {
    expect(missingCostsQuerySchema.parse({ storeIds: '11,12', after: '41' })).toEqual({
      ...{ storeIds: ['11', '12'], after: '41', limit: 50 },
    });
    expect(missingCostsQuerySchema.safeParse({ after: '41', before: '42' }).success).toBe(false);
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
});
