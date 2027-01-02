import {
  costProductsQuerySchema,
  costsWithoutWalletLink,
  expenseEntriesQuerySchema,
  expensesQuerySchema,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  FOR_THE_BUSINESS,
  foundProductsOf,
  pickedFor,
  scopeBodyOf,
  storeIdOf,
  withoutProduct,
} from '../../dashboard/costs/model/cost-for';
import {
  allCostsOf,
  areCostsNarrowed,
  costParamsOf,
  entryParamsOf,
  EVERY_COST,
  historyOf,
  parseCostsSearch,
  withCostsChange,
} from '../../dashboard/costs/model/costs-search';

describe('the costs the forecast leaves out', () => {
  it('are what its link asks the server for, and what "Clear filters" drops', () => {
    const search = parseCostsSearch(costsWithoutWalletLink('30').search);

    expect(search).toEqual({ tab: 'costs', wallet: 'none', due: '30' });
    expect(costParamsOf(search)).toEqual({ wallet: 'none', dueWithin: '30' });
    expect(expensesQuerySchema.safeParse(costParamsOf(search)).success).toBe(true);
    expect([search, withCostsChange(search, EVERY_COST)].map(areCostsNarrowed)).toEqual([true, false]);
  });

  it('are not asked for by an address nobody made', () => {
    expect(parseCostsSearch({ wallet: '12', due: '31', cost: 'rent' })).toEqual({});
  });
});

describe('the history of one cost', () => {
  const COST = '9007199254740993';

  const listed = { tab: 'costs', wallet: 'none', from: '2027-01-01', to: '2027-01-31' } as const;
  const history = parseCostsSearch({ ...withCostsChange(listed, historyOf(listed, COST)) });

  it('is every day of that cost, whatever days the list shows', () => {
    expect(entryParamsOf(history)).toEqual({ expenseId: COST });
    expect(expenseEntriesQuerySchema.safeParse(entryParamsOf(history)).success).toBe(true);
  });

  it('gives the list its filters and days back, whatever days were picked in it', () => {
    const narrowed = withCostsChange(history, { from: '2026-12-01', to: undefined });

    for (const left of [history, narrowed]) {
      expect(parseCostsSearch({ ...withCostsChange(left, allCostsOf(left)) })).toEqual(listed);
    }
  });

  it('changes nothing of a list it was not opened from', () => {
    expect(withCostsChange(listed, allCostsOf(listed))).toEqual(listed);
  });
});

describe('the product a cost is for', () => {
  it('is searched for in the store chosen, or in every one', () => {
    const inStore = { storeId: '7', product: null };

    expect([FOR_THE_BUSINESS, inStore].map(storeIdOf)).toEqual([undefined, '7']);
    expect(costProductsQuerySchema.safeParse({ q: 'watch', storeId: storeIdOf(inStore), limit: '8' }).success).toBe(
      true,
    );
  });

  it('keeps the store it was found in', () => {
    expect(foundProductsOf([{ id: '12', name: 'Watch', storeId: '7' }])).toEqual([
      { id: '12', title: 'Watch', storeId: '7' },
    ]);
  });

  it.each([
    ['the whole business', FOR_THE_BUSINESS],
    ['one store', { storeId: '7', product: null }],
  ])('moves the cost to its store, and removing it puts back %s', (_before, before) => {
    const picked = pickedFor(before, { id: '12', title: 'Watch', storeId: '7' });

    expect(scopeBodyOf(picked)).toEqual({ storeId: '7', productId: '12' });
    expect(withoutProduct(picked)).toEqual(before);
  });
});
