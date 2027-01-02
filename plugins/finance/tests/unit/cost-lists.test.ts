import { describe, expect, it } from 'vitest';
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
    expenses: () => service.expenses(SCOPE, PAGE),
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
