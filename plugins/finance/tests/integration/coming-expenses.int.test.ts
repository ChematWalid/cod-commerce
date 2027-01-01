import { monthOf, type OutlookView } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { DUE_EXPENSES, type DueExpenses } from '../../domain/ports/due-expenses.port';
import { costsKit, dayFromToday, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';

const kit = financeApiKit(985);
const { a, b, app, sql, newId, scopeOf, store, outlook } = kit;
const { add } = costsKit(kit);

const comingIn = async (days: string) => ((await outlook(days)).body as OutlookView).due;

beforeAll(async () => {
  await store().asOwner(a());
});

describe('the costs still to come', () => {
  it('are each day one falls due within the window, and none of a stopped one or of another business', async () => {
    await add({ name: 'Rent', schedule: 'monthly', startsOn: dayFromToday(5) });
    const stopped = await add({ name: 'Stopped', schedule: 'monthly', startsOn: dayFromToday(5) });
    idOf(await kit.stopExpense(stopped, today()), 200);
    await store().asOwner(b());
    await add({ name: 'Theirs', schedule: 'monthly', startsOn: dayFromToday(5) });
    await store().asOwner(a());

    const [month, quarter] = [await comingIn('30'), await comingIn('90')];

    expect(month).toEqual([{ name: 'Rent', category: 'rent', dueOn: dayFromToday(5), amount: 20_000 }]);
    expect(quarter.length).toBeGreaterThanOrEqual(3);
    expect(new Set(quarter.map(({ name }) => name))).toEqual(new Set(['Rent']));
  });
});

describe('the salaries still to come', () => {
  const { first, last } = monthOf(today());
  const member = async ({ businessId }: BusinessFixture, baseSalary: number, status = 'active'): Promise<string> => {
    const id = newId();
    await sql(
      `INSERT INTO team_member (id, "businessId", email, "emailKey", status, "commissionConfigIds", "baseSalary",
         "receivingOrders", "createdAt", "updatedAt") VALUES ($1, $2, $3, $3, $4, '{}', $5, true, now(), now())`,
      [id, businessId, `member-${id}@example.test`, status, baseSalary],
    );
    return id;
  };
  const paid = async ({ businessId }: BusinessFixture, memberId: string, amount: number, about?: string) => {
    const id = newId();
    await sql(
      `INSERT INTO expense_entry (id, "businessId", "salaryPaymentId", "administratorId", "memberId", "dueOn", amount,
         "aboutEntryId", note, "createdAt") VALUES ($1, $2, $1, 1, $3, $4, $5, $6, 'paid', now())`,
      [id, businessId, memberId, first, amount, about ?? null],
    );
    return id;
  };
  const salaries = async (business: BusinessFixture) => {
    const due = await app()
      .get<DueExpenses>(DUE_EXPENSES)
      .between(await scopeOf(business.businessId), first, last);
    return due.filter(({ category }) => category === 'salaries');
  };

  it('are what active members earn less what was paid this month, corrections included', async () => {
    const paidMember = await member(a(), 30_000);
    await member(a(), 40_000);
    await member(a(), 99_000, 'inactive');
    await member(b(), 77_000);
    const payment = await paid(a(), paidMember, 30_000);

    expect(await salaries(a())).toEqual([{ name: null, category: 'salaries', dueOn: last, amount: 40_000 }]);
    await paid(a(), paidMember, -30_000, payment);
    expect(await salaries(a())).toMatchObject([{ amount: 70_000 }]);
  });
});
