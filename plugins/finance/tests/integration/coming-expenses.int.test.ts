import { daysAfter, dueDaysOf, type ExpensesView, type ExpenseView, monthOf, type OutlookView } from '@cod/shared';
import { type BusinessFixture, withoutGenerated } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { DUE_EXPENSES, type DueExpenses } from '../../domain/ports/due-expenses.port';
import { costsKit, dayFromToday, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { refusalsKit } from './refusals-kit';

const kit = financeApiKit(985);
const { a, b, app, sql, newId, scopeOf, store, outlook } = kit;
const { add } = costsKit(kit);
const { without } = refusalsKit(kit);

const forecast = async (days: string) => (await outlook(days)).body as OutlookView;
const comingIn = async (days: string) => (await forecast(days)).due;

beforeAll(async () => {
  await store().asOwner(a());
});

describe('the costs still to come', () => {
  it('are each day one falls due within the window, and none of a stopped one or of another business', async () => {
    const walletId = await kit.holding(1_000);
    await add({ name: 'Rent', schedule: 'monthly', startsOn: dayFromToday(5), walletId });
    const stopped = await add({ name: 'Stopped', schedule: 'monthly', startsOn: dayFromToday(5), walletId });
    idOf(await kit.stopExpense(stopped, today()), 200);
    await store().asOwner(b());
    await add({ name: 'Theirs', schedule: 'monthly', startsOn: dayFromToday(5), walletId: await kit.holding(1_000) });
    await store().asOwner(a());

    const [month, quarter] = [await comingIn('30'), await comingIn('90')];

    expect(month).toEqual([{ name: 'Rent', category: 'rent', dueOn: dayFromToday(5), amount: 20_000 }]);
    expect(quarter.length).toBeGreaterThanOrEqual(3);
    expect(new Set(quarter.map(({ name }) => name))).toEqual(new Set(['Rent']));
  });
});

describe('the costs no wallet pays', () => {
  const secret = 31_337;

  it('are told beside the forecast, within its window and of the business alone, and never lower its cash', async () => {
    await store().asOwner(b());
    await add({ name: 'Theirs', schedule: 'once', startsOn: dayFromToday(3), amount: 77 });
    await store().asOwner(a());
    const before = await forecast('30');
    await add({ name: 'Unpaid', schedule: 'once', startsOn: dayFromToday(3), amount: secret });
    await add({ name: 'Later', schedule: 'once', startsOn: dayFromToday(40), amount: 900 });
    const cash = await kit.holding(35_000);
    await add({ name: 'Internet', schedule: 'once', startsOn: dayFromToday(3), amount: 5_000, walletId: cash });

    const after = await forecast('30');

    expect([before.dueWithoutWallet, after.dueWithoutWallet]).toEqual(['0', String(secret)]);
    expect(Number(after.cashAfter) - Number(before.cashAfter)).toBe(30_000);
    expect(Number(after.dueTotal) - Number(before.dueTotal)).toBe(5_000);
    expect(after.due.map(({ name }) => name)).not.toContain('Unpaid');
  });

  it.each(['7', '30', '90'])(
    'are the list the forecast of %s days links to, and add up to its amount',
    async (days) => {
      await add({ name: 'Cleaning', schedule: 'weekly', startsOn: dayFromToday(-3), amount: 1_100 });
      const ending = await add({
        name: 'Cleaning that ends',
        schedule: 'weekly',
        startsOn: dayFromToday(1),
        amount: 130,
      });
      idOf(await kit.stopExpense(ending, dayFromToday(10)), 200);
      const stopped = await add({ name: 'Ended', schedule: 'weekly', startsOn: today(), amount: 170 });
      idOf(await kit.stopExpense(stopped, dayFromToday(1)), 200);
      await add({ name: 'Tape', schedule: 'per-order', category: 'packaging', amount: 25 });
      const rising = await add({ name: 'Hosting', schedule: 'weekly', startsOn: dayFromToday(2), amount: 500 });
      idOf(await kit.changeExpense(rising, { amount: 600, validFrom: dayFromToday(9) }), 200);
      const lastDay = dayFromToday(Number(days));
      const amountOn = ({ amounts }: ExpenseView, day: string): number =>
        amounts.find(({ validFrom }) => validFrom <= day)?.amount ?? 0;
      const dueIn = (cost: ExpenseView): number =>
        dueDaysOf(
          ...([cost.schedule, cost.startsOn, daysAfter(cost.nextDueOn ?? '', -1)] as const),
          cost.endsOn !== null && cost.endsOn < lastDay ? cost.endsOn : lastDay,
        ).reduce((sum, day) => sum + amountOn(cost, day), 0);

      const { rows } = (await kit.expenses({ wallet: 'none', dueWithin: days, limit: '100' })).body as ExpensesView;

      const { dueWithoutWallet } = await forecast(days);
      expect(String(rows.reduce((sum, cost) => sum + dueIn(cost), 0))).toBe(dueWithoutWallet);
      expect(rows.every(({ walletId }) => walletId === null)).toBe(true);
      expect(rows.every((cost) => dueIn(cost) > 0)).toBe(true);
      const names = rows.map(({ name }) => name);
      expect(names).toEqual(expect.arrayContaining(['Unpaid', 'Cleaning', 'Hosting']));
      for (const left of ['Internet', 'Rent', 'Ended', 'Tape', 'Theirs']) expect(names).not.toContain(left);
    },
  );

  it('are listed without a window too, ended ones with them, and never a cost per order', async () => {
    const { rows } = (await kit.expenses({ wallet: 'none', limit: '100' })).body as ExpensesView;

    const names = rows.map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(['Unpaid', 'Later', 'Ended']));
    expect(names).not.toContain('Tape');
    expect(names).not.toContain('Internet');
  });

  it('are paged one by one within the window, all of them and none twice', async () => {
    for (const name of ['Water', 'Phone']) await add({ name, schedule: 'once', startsOn: dayFromToday(3) });
    const filters = { wallet: 'none', dueWithin: '30' };
    const pageOf = async (query: Readonly<Record<string, string>>) =>
      (await kit.expenses({ ...filters, ...query })).body as ExpensesView;
    const all = (await pageOf({ limit: '100' })).rows.map(({ id }) => id);

    const paged: string[][] = [];
    let cursor: string | null = null;
    do {
      const page: ExpensesView = await pageOf({ limit: '1', ...(cursor !== null && { cursor }) });
      paged.push(page.rows.map(({ id }) => id));
      cursor = page.nextCursor;
    } while (cursor !== null && paged.length < all.length);

    expect(all.length).toBeGreaterThanOrEqual(2);
    expect(new Set(all).size).toBe(all.length);
    expect(paged).toEqual(all.map((id) => [id]));
    expect(cursor).toBeNull();
  });

  it.each([
    ['wallet', '12'],
    ['dueWithin', '31'],
  ])('are asked for in no other way: %s %s', async (field, value) => {
    expect((await kit.expenses({ [field]: value })).status).toBe(422);
  });

  it('stay hidden from who may not see expenses', async () => {
    await without('finance.expenses.view');

    const answer = await outlook('30');

    expect(answer.status).toBe(403);
    expect(withoutGenerated(answer.text)).not.toMatch(/31337|dueWithoutWallet/);
    await store().asOwner(a());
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
  const salaries = async (business: BusinessFixture, until = last) => {
    const { due } = await app()
      .get<DueExpenses>(DUE_EXPENSES)
      .between(await scopeOf(business.businessId), first, until);
    return due.filter(({ category }) => category === 'salaries');
  };

  it('are what active members earn less what was paid this month, corrections included', async () => {
    const paidMember = await member(a(), 30_000);
    await member(a(), 40_000);
    await member(a(), 99_000, 'inactive');
    await member(b(), 77_000);
    const payment = await paid(a(), paidMember, 30_000);

    expect(await salaries(a())).toEqual([{ name: null, category: 'salaries', dueOn: last, amount: 40_000 }]);
    const nextEnd = monthOf(daysAfter(last, 1)).last;
    expect((await salaries(a(), nextEnd)).map(({ dueOn, amount }) => [dueOn, amount])).toEqual([
      ...[
        [last, 40_000],
        [nextEnd, 70_000],
      ],
    ]);
    await paid(a(), paidMember, -30_000, payment);
    expect(await salaries(a())).toMatchObject([{ amount: 70_000 }]);
  });
});
