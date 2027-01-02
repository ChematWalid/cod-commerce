import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { CostListsService } from '../../application/costs/cost-lists.service';
import type { ListedAdSpend } from '../../domain/ports/ad-spends.port';
import type { ListedExpense, ListedExpenseEntry } from '../../domain/ports/expenses.port';
import { costWorld } from '../fakes/cost-world';
import { CALLER } from '../fakes/wallet-world';

const SCOPE = CALLER.scope;
const PAGE = { limit: 20 };
const occurredAt = new Date('2027-01-10T00:00:00Z');
const PRODUCTS = ['50', null, '50', '51'];

const rent = { name: 'Rent', category: 'rent', walletId: null } as const;
const scopedTo = (productId: string | null) => ({ storeId: productId === null ? null : '5', productId });

const COSTS = PRODUCTS.map((productId, at): ListedExpense => ({
  ...{ ...rent, ...scopedTo(productId), id: String(at + 1), occurredAt, schedule: 'monthly' },
  ...{ startsOn: '2027-01-10', nextDueOn: '2027-02-10', endsOn: null, amount: 900, amounts: [] },
}));
const ENTRIES = PRODUCTS.map((productId, at): ListedExpenseEntry => ({
  ...{ ...rent, ...scopedTo(productId), id: String(at + 1), occurredAt, expenseId: '9', actorId: '3' },
  ...{ dueOn: '2027-01-10', amount: 900, corrections: [] },
}));
const SPENDS = PRODUCTS.map((productId, at): ListedAdSpend => ({
  ...{ ...scopedTo(productId), id: String(at + 1), occurredAt, platform: 'meta', currency: 'DZD', amount: 900 },
  ...{ spentOn: '2027-01-10', adId: null, walletId: null, note: null, actorId: '3', dzdPer100: null },
  corrections: [],
}));

const LISTS = ['expenses', 'entries', 'adSpends'] as const;

function listed() {
  const { ports, productNamesOf } = costWorld();
  const reading = <Row>(rows: readonly Row[]) => ({ latestFirst: () => Promise.resolve(rows) });
  const service = new CostListsService({
    ...ports,
    expenses: { ...ports.expenses, ...reading(COSTS) },
    entries: { ...ports.entries, ...reading(ENTRIES) },
    adSpends: { ...ports.adSpends, ...reading(SPENDS) },
  });
  const pageOf = {
    expenses: () => service.expenses(SCOPE, { isWithoutWallet: false }, PAGE),
    entries: () => service.entries(SCOPE, {}, PAGE),
    adSpends: () => service.adSpends(SCOPE, {}, PAGE),
  };
  return { service, pageOf, productNamesOf };
}

describe('the product of a row', () => {
  it.each(LISTS)('has its name in %s, asked for once a page and each product once', async (list) => {
    const { pageOf, productNamesOf } = listed();

    const { rows } = await pageOf[list]();

    const named = rows.flatMap((row) => ('productName' in row ? [[row.id, row.productName]] : []));
    expect(Object.fromEntries(named)).toEqual({ 1: 'Watch', 2: null, 3: 'Watch', 4: null });
    expect(productNamesOf.mock.calls.map(([, ids]) => [...ids].sort())).toEqual([['50', '51']]);
  });
});

describe('the costs asked for', () => {
  it.each([
    [undefined, undefined],
    [30, '2027-02-14'],
  ])('within %s days fall due up to the last day of the forecast, %s', async (dueWithin, dueBy) => {
    vi.useFakeTimers({ now: new Date('2027-01-15T09:00:00Z') });
    const { ports } = costWorld();
    const latestFirst = vi.fn<typeof ports.expenses.latestFirst>(() => Promise.resolve([]));
    const service = new CostListsService({ ...ports, expenses: { ...ports.expenses, latestFirst } });

    await service.expenses(SCOPE, { isWithoutWallet: true, dueWithin }, PAGE);

    vi.useRealTimers();
    expect(latestFirst.mock.calls[0]?.[1]).toEqual({ today: '2027-01-15', isWithoutWallet: true, dueBy });
  });
});

describe('the history of one cost', () => {
  async function history() {
    const { ports, salaries } = costWorld();
    const byMonth = vi.spyOn(salaries.salaries, 'byMonth');
    const latestFirst = vi.fn<typeof ports.entries.latestFirst>(() => Promise.resolve([]));
    const service = new CostListsService({ ...ports, entries: { ...ports.entries, latestFirst } });
    const expenseId = await ports.expenses.insert(SCOPE, {
      ...{ ...rent, ...scopedTo(null), schedule: 'monthly', startsOn: '2027-01-10', nextDueOn: '2027-01-10' },
      actorId: 3,
    });
    return { service, expenseId, latestFirst, byMonth };
  }

  it('names the cost, and has no salaries in it', async () => {
    const { service, expenseId, latestFirst, byMonth } = await history();

    const { rows, costName } = await service.entries(SCOPE, { expenseId }, PAGE);

    expect([rows, costName]).toEqual([[], 'Rent']);
    expect(latestFirst.mock.calls[0]?.[1]).toMatchObject({ expenseId });
    expect(byMonth).not.toHaveBeenCalled();
  });

  it('is refused for a cost the business does not have', async () => {
    const { service, latestFirst } = await history();

    await expect(service.entries(SCOPE, { expenseId: '77' }, PAGE)).rejects.toMatchObject({
      code: C.EXPENSE_NOT_FOUND,
    });
    expect(latestFirst).not.toHaveBeenCalled();
  });
});
