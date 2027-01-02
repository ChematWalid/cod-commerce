import { describe, expect, it } from 'vitest';
import { costRows, type GivenCosts } from '../../../finance/tests/fakes/cost-rows';
import { BEFORE, BUSINESS, DAY, FROM, LATE, moneyRows, STORE, together } from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { CHANGE_COUNT_SQL, NEWEST_CHANGES_SQL } from '../../infrastructure/profit-changes.sql';

const kit = financeKit(1021);
const PER_ORDER = { schedule: 'per-order', startsOn: '2026-11-01' } as const;
const PAID = { dueOn: DAY, amount: 20_000, createdAt: LATE } as const;
const [EARLIER_DAY, LATER] = ['2026-12-05', '2027-01-09T10:00:00.000Z'];

interface Told {
  readonly id: string;
  readonly kind: string;
  readonly [column: string]: unknown;
}

const given = (costs: GivenCosts) => together(moneyRows({}), costRows(costs));
const listed = (costs: GivenCosts, seesExpenses: boolean): Promise<Told[]> =>
  overRows(kit.sql)<Told>(
    NEWEST_CHANGES_SQL,
    [BUSINESS, FROM, BEFORE, null, seesExpenses, null, null, 50],
    given(costs),
  );
const countOf = async (costs: GivenCosts, seesExpenses: boolean): Promise<number | undefined> => {
  const range = [BUSINESS, FROM, BEFORE, null, seesExpenses];
  return (await overRows(kit.sql)<{ changes: number }>(CHANGE_COUNT_SQL, range, given(costs)))[0]?.changes;
};

const CHANGES: readonly [string, GivenCosts, string][] = [
  ['a rent', { expenses: [{ entries: [PAID] }] }, 'expense-changed'],
  ['a rent of one store', { expenses: [{ storeId: STORE, entries: [PAID] }] }, 'expense-changed'],
  ['a salary', { salaries: [PAID] }, 'salary-changed'],
  [
    'a cost on every order',
    { expenses: [{ ...PER_ORDER, amounts: [{ validFrom: DAY, amount: 50, createdAt: LATE }] }] },
    'order-expense-changed',
  ],
  [
    'the category of a cost',
    {
      expenses: [
        {
          entries: [{ ...PAID, createdAt: `${DAY}T10:00:00.000Z` }],
          changes: [{ kind: 'category', fromDay: DAY, createdAt: LATE }],
        },
      ],
    },
    'expense-redefined',
  ],
];

describe('a past range that changed', () => {
  it.each(CHANGES)('by %s says so to who sees costs', async (_case, costs, kind) => {
    expect((await listed(costs, true)).map((row) => row.kind)).toEqual([kind]);
  });

  it('by any cost reads the same, in every column, to who does not', async () => {
    const told = await Promise.all(CHANGES.map(async ([, costs]) => listed(costs, false)));
    const [[asRent] = []] = told;

    expect(asRent).toMatchObject({ kind: 'some-cost-changed', day: DAY, storeId: null, expenseId: null });
    expect(told).toEqual(CHANGES.map(() => [asRent]));
  });

  it('counts for each reader the changes their own list holds', async () => {
    const costs: GivenCosts = {
      expenses: [{ storeId: STORE, entries: [PAID] }, { entries: [PAID, { ...PAID, dueOn: EARLIER_DAY }] }],
      salaries: [PAID, { ...PAID, createdAt: LATER }],
    };

    for (const seesExpenses of [true, false]) {
      expect(await countOf(costs, seesExpenses)).toBe((await listed(costs, seesExpenses)).length);
    }
    expect([await countOf(costs, true), await countOf(costs, false)]).toEqual([5, 3]);
  });
});
