import type {
  AdSpendsView,
  ExchangeRatesView,
  ExpenseEntriesView,
  MemberNamesView,
  PermissionKey,
  SalariesView,
} from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { EVERY_KEY } from './refusals-kit';
import { salariesKit, thisMonth } from './salaries-kit';

const kit = financeApiKit(859);
const { a, b, store, sql } = kit;
const { add, entryIdOf } = costsKit(kit);
const { employee, paid, paymentOf } = salariesKit(kit);
const PAGE = { limit: '100' };
const RIGHT = { amount: 1, note: 'typed wrong' };
const spent = { platform: 'meta', currency: 'DZD', amount: 5, spentOn: today() };

const LISTS = [
  ['recorded costs', ['finance.expenses.view'], () => kit.expenseEntries(PAGE)],
  ['ad spend', ['finance.ad-spend.view'], () => kit.adSpends(PAGE)],
  ['rates', ['finance.ad-spend.view'], () => kit.rates(PAGE)],
] as const satisfies readonly (readonly [string, readonly PermissionKey[], unknown])[];

type Listed = ExpenseEntriesView | AdSpendsView | ExchangeRatesView | SalariesView;

const personOf = async (email: string): Promise<{ readonly id: string; readonly name: string }> => {
  const [row] = await sql<{ id: string; name: string }>(
    `SELECT id::text, "firstName" || ' ' || "lastName" AS name FROM administrator WHERE "emailAddress" = $1`,
    [email],
  );
  if (row === undefined) throw new Error(`nobody has the address ${email}`);
  return row;
};
const namesOf = (...people: readonly { readonly id: string; readonly name: string }[]): MemberNamesView =>
  Object.fromEntries(people.map(({ id, name }) => [id, name]));

const recorded = async (currency: string) => {
  const entryId = await entryIdOf(await add({ name: 'Rent' }));
  const spendId = idOf(await kit.recordAdSpend(spent));
  idOf(await kit.setRate({ currency, dzdPer100: 24_000, validFrom: today() }));
  return { entryId, spendId };
};

let owner: Awaited<ReturnType<typeof personOf>>;
let former: Awaited<ReturnType<typeof personOf>>;

beforeAll(async () => {
  await store().asOwner(b());
  await recorded('USD');
  owner = await personOf(a().owner.email);
  const member = await store().signInAsMember(a(), EVERY_KEY);
  former = await personOf(member.email);
  const { entryId, spendId } = await recorded('USD');
  await store().asOwner(a());
  idOf(await kit.setRate({ currency: 'EUR', dzdPer100: 26_000, validFrom: today() }));
  idOf(await kit.correctExpense(entryId, RIGHT));
  idOf(await kit.correctAdSpend(spendId, RIGHT));
  await sql('UPDATE administrator SET "deletedAt" = now() WHERE "emailAddress" = $1', [member.email]);
});

describe('who recorded it', () => {
  it.each(LISTS)('is named on %s, a former member too, for who sees just that list', async (_list, keys, read) => {
    await store().signInAsMember(a(), keys);

    const { status, body } = await read();

    expect(status).toBe(200);
    expect((body as Listed).members).toEqual(namesOf(owner, former));
  });

  it('is the member who added the cost, and who corrected it stays apart', async () => {
    await store().asOwner(a());

    const { rows } = (await kit.expenseEntries(PAGE)).body as ExpenseEntriesView;

    expect(rows).toMatchObject([{ actorId: former.id, corrections: [{ actorId: owner.id }] }]);
  });

  it('of a salary is told only where its payments are', async () => {
    await store().asOwner(a());
    const paidMember = await employee(a(), 31_337);
    await store().asOwner(a());
    await paid(paidMember);
    idOf(await kit.correctSalary((await paymentOf(paidMember)).id, RIGHT));
    await store().signInAsMember(a(), ['finance.expenses.view', 'team.salaries.view']);

    const payments = (await kit.salaries(thisMonth(), PAGE)).body as SalariesView;
    await store().signInAsMember(a(), ['finance.expenses.view']);
    const costs = (await kit.expenseEntries(PAGE)).body as ExpenseEntriesView;

    expect(payments.members).toEqual(namesOf(owner));
    expect(costs.rows.find(({ kind }) => kind === 'salaries')).toEqual({
      ...{ kind: 'salaries', category: 'salaries', month: thisMonth(), amount: 1 },
    });
    expect((await kit.salaries(thisMonth(), PAGE)).status).toBe(403);
  });
});
