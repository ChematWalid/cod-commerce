import { randomUUID } from 'node:crypto';
import {
  type ExpenseEntriesView,
  FINANCE_ROUTES as R,
  type LedgerPageView,
  type LedgerRowView,
  type OutlookView,
  type PermissionKey,
  type SalariesView,
} from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, dayFromToday, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { EVERY_KEY } from './refusals-kit';
import { type Employee, salariesKit, thisMonth } from './salaries-kit';

const kit = financeApiKit(995);
const { a, store, sql, ledger, expenseEntries } = kit;
const { employee, paid, paymentOf } = salariesKit(kit);
const { add } = costsKit(kit);

const [FIRST, SECOND, CORRECTED] = [31_337, 41_443, 43_009];
const TOTAL = FIRST + CORRECTED;
const NOT_PAID_YET = 52_361;
const WITHOUT_SALARIES: readonly PermissionKey[] = EVERY_KEY;
const correction = { amount: CORRECTED, note: 'Yacine worked on Friday', idempotencyKey: randomUUID() };

let employees: readonly Employee[];
let correctedId: string;

const named = ({ memberId }: Employee, firstName: string) =>
  sql('UPDATE team_member SET "firstName" = $2, "lastName" = $3 WHERE id = $1', [memberId, firstName, 'Secret']);
const secretsIn = (text: string): readonly string[] => {
  const people = [...employees.flatMap(({ memberId, email }) => [memberId, email]), 'Nadjia', 'Yacine', 'Secret'];
  const numbers: readonly string[] = text.match(/\d+/g) ?? [];
  const amounts = [FIRST, SECOND, CORRECTED, CORRECTED - SECOND].map(String);
  return [...people.filter((name) => text.includes(name)), ...amounts.filter((amount) => numbers.includes(amount))];
};
const pageOf = async (query: Readonly<Record<string, string>> = {}): Promise<LedgerPageView> => {
  const answer = await ledger({ limit: '100', ...query });
  expect(answer.status, answer.text).toBe(200);
  return answer.body as LedgerPageView;
};

beforeAll(async () => {
  await store().asOwner(a());
  await kit.holding(500_000);
  await add({ startsOn: dayFromToday(-1), name: 'Yesterday' });
  await add({ name: 'Rent' });
  await employee(a(), NOT_PAID_YET);
  employees = [await employee(a(), FIRST), await employee(a(), SECOND)];
  for (const [index, name] of ['Nadjia', 'Yacine'].entries()) {
    const member = employees[index];
    if (member === undefined) throw new Error(`nobody to call ${name}`);
    await named(member, name);
    await paid(member);
  }
  const second = employees[1];
  if (second === undefined) throw new Error('only one employee');
  correctedId = (await paymentOf(second)).id;
  idOf(await kit.correctSalary(correctedId, correction));
});

describe('salaries for who may see them', () => {
  it('are each payment, with the name of the member, its day and its amount', async () => {
    await store().signInAsMember(a(), ['team.salaries.view', 'finance.expenses.view']);

    const { rows } = (await kit.salaries(thisMonth())).body as SalariesView;

    expect(rows.map(({ name, paidOn, bookedAmount, amount }) => [name, paidOn, bookedAmount, amount])).toEqual([
      ['Yacine Secret', today(), SECOND, CORRECTED],
      ['Nadjia Secret', today(), FIRST, FIRST],
    ]);
  });

  it('are single entries of the ledger', async () => {
    await store().asOwner(a());

    const { rows } = await pageOf({ types: 'salary,salary-correction' });

    expect(rows.map(({ amount }) => amount)).toEqual([SECOND - CORRECTED, -SECOND, -FIRST]);
  });
});

describe('salaries for who may not see them', () => {
  beforeAll(async () => {
    await store().signInAsMember(a(), WITHOUT_SALARIES);
  });

  it.each([
    ['costs', 200, () => kit.expenses({ limit: '100' })],
    ['booked costs', 200, () => expenseEntries({ limit: '100' })],
    ['the ledger', 200, () => ledger({ limit: '100' })],
    ['the salaries of the ledger', 200, () => ledger({ types: 'salary' })],
    ['the corrected salaries of the ledger', 200, () => ledger({ types: 'salary-correction', direction: 'out' })],
    ['the money that went out', 200, () => ledger({ direction: 'out' })],
    ['the forecast', 200, () => kit.outlook('30')],
    ['the salaries themselves', 403, () => kit.salaries(thisMonth())],
    ['a correction', 403, () => kit.correctSalary(correctedId, { amount: 1, note: 'x' })],
    ['a correction as if it were a cost', 404, () => kit.correctExpense(correctedId, { amount: 1, note: 'x' })],
    [
      'a correction sent again',
      403,
      () => store().rest('POST', R.salaryCorrection.replace(':id', correctedId), correction),
    ],
  ])('say no name, no member and no single amount in %s', async (_where, status, call) => {
    const answer = await call();

    expect(answer.status, answer.text).toBe(status);
    expect(secretsIn(answer.text)).toEqual([]);
  });

  it('are in the forecast as one line without a person', async () => {
    const { due } = (await kit.outlook('30')).body as OutlookView;

    expect(due.filter(({ category }) => category === 'salaries')[0]).toMatchObject({ name: null });
  });

  it('are one row of the costs for the whole month, also when one day is asked for', async () => {
    const monthOfSalaries = { kind: 'salaries', category: 'salaries', month: thisMonth(), amount: TOTAL };

    for (const day of [today(), `${thisMonth()}-01`, `${thisMonth()}-28`]) {
      const { rows } = (await expenseEntries({ from: day, to: day })).body as ExpenseEntriesView;
      expect(rows.filter(({ kind }) => kind === 'salaries')).toEqual([monthOfSalaries]);
    }
    const { rows } = (await expenseEntries({ from: dayFromToday(40) })).body as ExpenseEntriesView;
    expect(rows).toEqual([]);
  });

  it('are one row of the ledger for the day, its corrections in it', async () => {
    const { rows } = await pageOf({ types: 'salary' });

    expect(rows).toMatchObject([
      { type: 'salary', amount: -TOTAL, isDayTotal: true, actorId: null, note: null, groupId: null },
    ]);
  });

  it.each([1, 2, 3])('neither repeat nor skip a row of the ledger in pages of %i', async (limit) => {
    const whole = (await pageOf()).rows;
    const walked: LedgerRowView[] = [];
    let cursor: string | null = null;
    do {
      const page: LedgerPageView = await pageOf({ limit: String(limit), ...(cursor === null ? {} : { cursor }) });
      walked.push(...page.rows);
      cursor = page.nextCursor;
    } while (cursor !== null);

    expect(walked).toEqual(whole);
    expect(whole).toHaveLength(2);
  });

  it.each([1, 2])('neither repeat nor skip a row of the costs in pages of %i', async (limit) => {
    const whole = ((await expenseEntries({ limit: '100' })).body as ExpenseEntriesView).rows;
    const walked: ExpenseEntriesView['rows'][number][] = [];
    let cursor: string | null = null;
    do {
      const query = { limit: String(limit), ...(cursor === null ? {} : { cursor }) };
      const page = (await expenseEntries(query)).body as ExpenseEntriesView;
      walked.push(...page.rows);
      cursor = page.nextCursor;
    } while (cursor !== null);

    expect(walked).toEqual(whole);
    expect(whole).toHaveLength(3);
  });

  it('leave the net total as it is for everybody', async () => {
    const [grouped] = (await pageOf()).totals;
    await store().asOwner(a());
    const [single] = (await pageOf()).totals;

    expect(grouped?.net).toBe(single?.net);
    expect(grouped?.net).toBe(String(500_000 - TOTAL));
  });
});

describe('the activity log of a corrected salary', () => {
  it('says that it was done, with no amount, name or note', async () => {
    const log = await sql<{ businessId: string; summary: string; diff: unknown }>(
      `SELECT "businessId"::text AS "businessId", summary, diff FROM activity_log
         WHERE action = 'finance.salary.corrected'`,
    );

    expect(log).toMatchObject([{ businessId: a().businessId, diff: {} }]);
    expect(secretsIn(JSON.stringify(log))).toEqual([]);
  });
});
