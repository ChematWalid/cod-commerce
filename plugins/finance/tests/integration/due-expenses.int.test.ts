import { BUSINESS_TIME_ZONE, dayStartIn, nextDueDayOf, type TenantScope } from '@cod/shared';
import { ConfigService, Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookDueExpenses } from '../../application/costs/book-due-expenses.service';
import { ProcessDueExpensesService } from '../../application/costs/process-due-expenses.service';
import { EXPENSES_PROCESS_DUE_TASK_ID } from '../../domain/constants';
import { costsKit, dayFromToday, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';

const kit = financeApiKit(984);
const { a, b, app, sql, store, holding } = kit;
const { add, expenseOf } = costsKit(kit);

const noonOn = (day: string): Date => new Date(dayStartIn(day, BUSINESS_TIME_ZONE).getTime() + 12 * 3_600_000);
const runOn = (day: string) => app().get(ProcessDueExpensesService).run(noonOn(day));
const daysOf = async (expenseId: string): Promise<readonly string[]> =>
  (
    await sql<{ day: string }>(
      `SELECT "dueOn"::text AS day FROM expense_entry WHERE "expenseId" = $1 AND "aboutEntryId" IS NULL ORDER BY "dueOn"`,
      [expenseId],
    )
  ).map(({ day }) => day);
const paidFrom = (walletId: string) =>
  sql<{ amount: string; occurredAt: Date }>(
    `SELECT amount::text, "occurredAt" FROM wallet_transaction WHERE "walletId" = $1 AND type = 'expense'
       ORDER BY "occurredAt"`,
    [walletId],
  );
const bookingOn = (expenseId: string, day: string) => (tx: TenantScope) =>
  app().get(BookDueExpenses).book(tx, expenseId, day);

beforeEach(async () => {
  await store().asOwner(a());
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the daily booking of costs', () => {
  it('is one of the scheduled tasks', () => {
    const { tasks } = app().get(ConfigService).schedulerOptions;

    expect(tasks.map(({ id }) => id)).toContain(EXPENSES_PROCESS_DUE_TASK_ID);
  });

  it('books a monthly rent once on its day, however often it runs', async () => {
    const walletId = await holding(90_000);
    const startsOn = dayFromToday(3);
    const id = await add({ schedule: 'monthly', startsOn, walletId });

    await runOn(startsOn);
    await runOn(startsOn);

    expect(await daysOf(id)).toEqual([startsOn]);
    expect(await paidFrom(walletId)).toMatchObject([{ amount: '-20000' }]);
    expect((await expenseOf(id)).nextDueOn).toBe(nextDueDayOf('monthly', startsOn, startsOn));
  });

  it('books it once when two runs meet: the second waits for the first', async () => {
    const walletId = await holding(90_000);
    const startsOn = dayFromToday(3);
    const id = await add({ schedule: 'monthly', startsOn, walletId });
    const first = await heldTransaction(kit, a().businessId, bookingOn(id, startsOn));
    const second = runOn(startsOn);
    await untilWaiting(kit);
    await first.commit();
    await second;

    expect([await daysOf(id), (await paidFrom(walletId)).length]).toEqual([[startsOn], 1]);
  });

  it('makes up three missed days, each on its own day', async () => {
    const walletId = await holding(90_000);
    const id = await add({ schedule: 'weekly', startsOn: dayFromToday(1), walletId });
    const days = [1, 8, 15].map(dayFromToday);

    await runOn(dayFromToday(16));

    expect(await daysOf(id)).toEqual(days);
    expect((await paidFrom(walletId)).map(({ occurredAt }) => occurredAt)).toEqual(
      days.map((day) => dayStartIn(day, BUSINESS_TIME_ZONE)),
    );
  });

  it('books the last day of a cost and none after it', async () => {
    const id = await add({ schedule: 'weekly', startsOn: dayFromToday(1) });
    idOf(await kit.stopExpense(id, dayFromToday(8)), 200);

    await runOn(dayFromToday(30));

    expect(await daysOf(id)).toEqual([1, 8].map(dayFromToday));
    expect(await expenseOf(id)).toMatchObject({ nextDueOn: null, isEnded: true });
  });

  it('books today of a cost that stops today', async () => {
    const id = await add({ schedule: 'monthly' });
    idOf(await kit.stopExpense(id, today()), 200);

    await runOn(dayFromToday(40));

    expect(await daysOf(id)).toEqual([today()]);
  });

  it('leaves the day due when the entry is rolled back', async () => {
    const startsOn = dayFromToday(2);
    const id = await add({ schedule: 'monthly', startsOn });
    const held = await heldTransaction(kit, a().businessId, bookingOn(id, startsOn));
    await held.rollBack();

    expect([await daysOf(id), (await expenseOf(id)).nextDueOn]).toEqual([[], startsOn]);
  });

  it('books each business from its own wallet', async () => {
    const startsOn = dayFromToday(2);
    const walletOfA = await holding(50_000);
    const costOfA = await add({ schedule: 'monthly', startsOn, walletId: walletOfA, amount: 1_000 });
    await store().asOwner(b());
    const walletOfB = await holding(50_000);
    const costOfB = await add({ schedule: 'monthly', startsOn, walletId: walletOfB, amount: 2_000 });

    const activity = () => sql('SELECT id FROM activity_log ORDER BY id');
    const before = await activity();

    await runOn(startsOn);

    expect(await activity()).toEqual(before);
    expect([await paidFrom(walletOfA), await paidFrom(walletOfB)]).toMatchObject([
      ...[[{ amount: '-1000' }], [{ amount: '-2000' }]],
    ]);
    expect(
      await sql('SELECT "businessId"::text FROM expense_entry WHERE "expenseId" = ANY($1::bigint[]) ORDER BY amount', [
        [costOfA, costOfB],
      ]),
    ).toEqual([{ businessId: a().businessId }, { businessId: b().businessId }]);
  });

  it('passes over a suspended business, and makes up each missed day on its own day once it is active', async () => {
    const walletId = await holding(90_000);
    const id = await add({ schedule: 'weekly', startsOn: dayFromToday(1), walletId });
    const become = (status: string) => sql('UPDATE business SET status = $2 WHERE id = $1', [a().businessId, status]);

    await become('suspended');
    await runOn(dayFromToday(8)).finally(() => become('active'));
    expect([await daysOf(id), await paidFrom(walletId)]).toEqual([[], []]);

    await runOn(dayFromToday(9));
    expect(await daysOf(id)).toEqual([1, 8].map(dayFromToday));
    expect((await paidFrom(walletId)).map(({ occurredAt }) => occurredAt)).toEqual(
      [1, 8].map((days) => dayStartIn(dayFromToday(days), BUSINESS_TIME_ZONE)),
    );
  });

  it('goes on after a cost it cannot book, fails, and books it once it can', async () => {
    const told = vi.spyOn(Logger, 'error').mockReturnValue(undefined);
    const startsOn = dayFromToday(2);
    const walletId = await holding(50_000);
    const broken = await add({ schedule: 'monthly', startsOn, walletId });
    const fine = await add({ schedule: 'monthly', startsOn });
    const archivedAt = (at: string) => sql(`UPDATE wallet SET "archivedAt" = ${at} WHERE id = $1`, [walletId]);
    await archivedAt('now()');

    await expect(runOn(startsOn)).rejects.toMatchObject({ code: 'finance.expenses-not-booked' });

    expect([await daysOf(broken), await daysOf(fine)]).toEqual([[], [startsOn]]);
    expect(told.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toMatchObject([
      { event: 'finance.expense.failed', businessId: a().businessId, expenseId: broken, schedule: 'monthly' },
    ]);
    await archivedAt('NULL');
    await runOn(startsOn);
    expect(await daysOf(broken)).toEqual([startsOn]);
  });
});
