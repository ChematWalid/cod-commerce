import { type PermissionKey, FINANCE_ROUTES as R } from '@cod/shared';
import type { BusinessFixture, StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, dayFromToday, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { EVERY_KEY, refusalsKit } from './refusals-kit';

const kit = financeApiKit(980);
const { a, b, store } = kit;
const { rent, add, entryIdOf, productIn } = costsKit(kit);
const { refusedWithoutAWrite, anonymously, without } = refusalsKit(kit);

interface Rows {
  readonly walletId: string;
  readonly storeId: string;
  readonly expenseId: string;
  readonly entryId: string;
  readonly adSpendId: string;
  readonly productId: string;
}

interface Route {
  readonly name: string;
  readonly needs: readonly PermissionKey[];
  readonly call: (rows: Rows) => Promise<StoreRestAnswer>;
}

const VIEW_COSTS = 'finance.expenses.view';
const VIEW_ADS = 'finance.ad-spend.view';
const FROM_WALLET = 'finance.entries.record';
const RIGHT = { amount: 1, note: 'typed wrong' };
const spent = { platform: 'meta', currency: 'DZD', amount: 5, spentOn: today() };

const READS: readonly Route[] = [
  { name: 'list costs', needs: [VIEW_COSTS], call: () => kit.expenses() },
  { name: 'list booked costs', needs: [VIEW_COSTS], call: () => kit.expenseEntries() },
  { name: 'list ad spend', needs: [VIEW_ADS], call: () => kit.adSpends() },
  { name: 'list rates', needs: [VIEW_ADS], call: () => kit.rates() },
];
const NAMING: readonly Route[] = [
  {
    name: 'list what was booked for one cost',
    needs: [VIEW_COSTS],
    call: ({ expenseId }) => kit.expenseEntries({ expenseId }),
  },
  {
    name: 'list the ads of a product',
    needs: ['finance.ad-spend.record'],
    call: ({ productId }) => kit.adsOfProduct(productId),
  },
  {
    name: 'add a cost paid from a wallet',
    needs: ['finance.expenses.add', FROM_WALLET],
    call: ({ walletId }) => kit.addExpense(rent({ walletId })),
  },
  {
    name: 'record ad spend paid from a wallet',
    needs: ['finance.ad-spend.record', FROM_WALLET],
    call: ({ walletId }) => kit.recordAdSpend({ ...spent, walletId }),
  },
  {
    name: 'add a cost of a store',
    needs: ['finance.expenses.add'],
    call: ({ storeId }) => kit.addExpense(rent({ storeId })),
  },
  {
    name: 'rename a cost',
    needs: [VIEW_COSTS, 'finance.expenses.edit'],
    call: ({ expenseId }) => kit.changeExpense(expenseId, { name: 'Taken over' }),
  },
  {
    name: 'pay a cost from another wallet',
    needs: [VIEW_COSTS, 'finance.expenses.edit', FROM_WALLET],
    call: ({ expenseId, walletId }) => kit.changeExpense(expenseId, { walletId }),
  },
  {
    name: 'stop a cost',
    needs: [VIEW_COSTS, 'finance.expenses.edit'],
    call: ({ expenseId }) => kit.stopExpense(expenseId, dayFromToday(40)),
  },
  {
    name: 'correct a booked cost',
    needs: [VIEW_COSTS, 'finance.expenses.correct'],
    call: ({ entryId }) => kit.correctExpense(entryId, RIGHT),
  },
  {
    name: 'correct ad spend',
    needs: [VIEW_ADS, 'finance.ad-spend.correct'],
    call: ({ adSpendId }) => kit.correctAdSpend(adSpendId, RIGHT),
  },
];
const ROUTES: readonly Route[] = [
  ...READS,
  ...NAMING,
  {
    name: 'set the next rate of a currency',
    needs: [VIEW_ADS, 'finance.exchange-rates.edit'],
    call: () => kit.setRate({ currency: 'USD', dzdPer100: 24_550, validFrom: dayFromToday(1) }),
  },
  { name: 'say there are no fixed costs', needs: ['finance.expenses.add'], call: () => kit.tellFixedCosts(true) },
];
const MISSING_ONE = ROUTES.flatMap((route) => route.needs.map((missing) => ({ ...route, missing })));
const UNKNOWN: Rows = {
  walletId: '9007199254740881',
  storeId: '9007199254740883',
  expenseId: '9007199254740885',
  entryId: '9007199254740887',
  adSpendId: '9007199254740889',
  productId: '2147483601',
};

let rows: Rows;
let rowsOfB: Rows;

const seeded = async (business: BusinessFixture, name: string): Promise<Rows> => {
  const productId = await productIn(business, business.stores[0]);
  const walletId = await kit.holding(1_000);
  const expenseId = await add({ schedule: 'monthly', name });
  const firstRate = await kit.setRate({ currency: 'USD', dzdPer100: 24_000, validFrom: today() });
  expect(firstRate.status, firstRate.text).toBe(201);
  const { body } = await kit.recordAdSpend({ ...spent, note: name });
  return {
    ...{ walletId, storeId: business.stores[0].id, expenseId, entryId: await entryIdOf(expenseId) },
    productId,
    adSpendId: (body as { readonly id: string }).id,
  };
};

beforeAll(async () => {
  rows = await seeded(a(), 'Costs of A');
  rowsOfB = await seeded(b(), 'Costs of B');
});

describe('who may use a route of costs, ad spend and rates', () => {
  it.each(ROUTES)('$name: refuses a caller who is not signed in', async ({ call }) => {
    await anonymously();

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(MISSING_ONE)('$name: refuses a member with every finance key but $missing', async ({ call, missing }) => {
    await without(missing);

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(ROUTES)('$name: refuses a member with every key on one store of two', async ({ call }) => {
    await store().signInAsMember(a(), EVERY_KEY, [a().stores[0]]);

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(ROUTES)('$name: takes a member who holds just what it needs', async ({ call, needs }) => {
    const own = await seeded(a(), 'Costs of A');
    await store().signInAsMember(a(), needs);

    const answer = await call(own);

    expect(answer.status, answer.text).toBeLessThan(300);
    expect(answer.text).not.toMatch(/isOverdrawn|balance/);
  });

  it.each(NAMING)("$name: answers another business's row as an unknown one", async ({ call }) => {
    await store().asOwner(a());

    const foreign = await refusedWithoutAWrite(() => call(rowsOfB), 404);

    expect(foreign.body).toEqual((await call(UNKNOWN)).body);
  });

  it("answers another business's wallet for one's own cost as an unknown one", async () => {
    await store().asOwner(a());
    const paidFrom = (walletId: string) => kit.changeExpense(rows.expenseId, { walletId });

    const foreign = await refusedWithoutAWrite(() => paidFrom(rowsOfB.walletId), 404);

    expect(foreign.body).toEqual((await paidFrom(UNKNOWN.walletId)).body);
  });

  it.each(READS)('$name: shows nothing of another business', async ({ call }) => {
    await store().asOwner(a());

    expect((await call(rows)).text).not.toContain('Costs of B');
  });

  it.each([
    ['POST', R.expenses],
    ['PATCH', R.expense],
    ['POST', R.expenseStop],
    ['POST', R.expenseCorrection],
    ['POST', R.adSpend],
    ['POST', R.adSpendCorrection],
    ['POST', R.exchangeRates],
  ] as const)('%s %s refuses a body that does not say it is JSON', async (method, route) => {
    await store().asOwner(a());

    const plain = new TextEncoder().encode('{}');
    const path = route.replace(':id', rows.expenseId);
    const answer = await store().restRaw(method, path, plain, { 'Content-Type': 'text/plain' });

    expect(answer.status).toBe(415);
  });
});

describe('the activity log', () => {
  it('names what was done to a cost, with no amount and no name', async () => {
    await store().asOwner(a());
    const expenseId = await add({ schedule: 'monthly', name: 'Secret landlord', amount: 31_337 });
    const entryId = await entryIdOf(expenseId);
    await kit.changeExpense(expenseId, { name: 'Secret office' });
    await kit.correctExpense(entryId, { amount: 31_336, note: 'secret note' });
    await kit.stopExpense(expenseId, today());

    const log = await kit.sql<{ action: string; summary: string; diff: unknown }>(
      `SELECT action, summary, diff FROM activity_log WHERE "businessId" = $1 AND action LIKE 'finance.expense.%' ORDER BY id`,
      [a().businessId],
    );

    expect(log.slice(-4).map(({ action }) => action)).toEqual([
      'finance.expense.added',
      'finance.expense.changed',
      'finance.expense.corrected',
      'finance.expense.stopped',
    ]);
    expect(JSON.stringify(log.map(({ summary, diff }) => [summary, diff]))).not.toMatch(/secret|3133[67]/i);
  });
});
