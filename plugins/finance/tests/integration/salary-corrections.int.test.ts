import { withoutGenerated } from '@cod/testing';
import {
  type ExpenseEntriesView,
  FINANCE_ERROR_CODES as C,
  FINANCE_ROUTES as R,
  type PermissionKey,
} from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type CorrectBookedAmountService,
  SALARY_CORRECTIONS,
} from '../../application/costs/correct-booked-amount.service';
import { idOf } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';
import { refusalsKit } from './refusals-kit';
import { salariesKit, thisMonth } from './salaries-kit';

const kit = financeApiKit(989);
const { a, b, app, sql, newId, store, inTransaction, salaries, correctSalary } = kit;
const { employee, paid, paymentOf } = salariesKit(kit);
const { refusedWithoutAWrite, anonymously } = refusalsKit(kit);

const SEES: readonly PermissionKey[] = ['team.salaries.view', 'finance.expenses.view'];
const CORRECTS: readonly PermissionKey[] = [...SEES, 'finance.expenses.correct'];
const WRONG = { amount: 0, note: 'paid by mistake' };

beforeAll(async () => {
  await store().asOwner(a());
});

const newPayment = async (amount = 30_000) => {
  await store().asOwner(a());
  const member = await employee(a(), amount);
  await paid(member);
  return { member, payment: await paymentOf(member) };
};
const ofMonth = async (): Promise<number | undefined> => {
  const { rows } = (await kit.expenseEntries({ limit: '100' })).body as ExpenseEntriesView;
  return rows.find((row) => row.kind === 'salaries')?.amount;
};
const cash = async (): Promise<number> => {
  const [sum] = await sql<{ balance: string }>(
    `SELECT COALESCE(SUM(amount), 0)::text AS balance FROM wallet_transaction WHERE "businessId" = $1`,
    [a().businessId],
  );
  return Number(sum?.balance);
};

describe('correcting a salary', () => {
  it('to 0 gives the wallet the money back and takes it off the month, on the day it was paid', async () => {
    const { member, payment } = await newPayment();
    const [cashBefore, monthBefore] = [await cash(), await ofMonth()];

    const id = idOf(await correctSalary(payment.id, WRONG));

    expect([(await cash()) - cashBefore, (await ofMonth()) ?? 0]).toEqual([30_000, Number(monthBefore) - 30_000]);
    expect(await paymentOf(member)).toMatchObject({
      ...{ bookedAmount: 30_000, amount: 0, paidOn: payment.paidOn },
      corrections: [{ id, amount: -30_000, note: WRONG.note }],
    });
    expect(
      await sql(
        `SELECT "dueOn"::text AS day, "memberId"::text AS "memberId", "aboutEntryId"::text AS about FROM expense_entry
           WHERE id = $1`,
        [id],
      ),
    ).toEqual([{ day: payment.paidOn, memberId: member.memberId, about: payment.id }]);
  });

  it('is refused to the person it was paid to, and to nobody else with the keys', async () => {
    await store().asOwner(a());
    const member = await employee(a(), 30_000, CORRECTS);
    await paid(member);
    const own = await paymentOf(member);
    const { payment: other } = await newPayment();
    await store().signIn(member, a().stores[0]);

    const answer = await refusedWithoutAWrite(() => correctSalary(own.id, WRONG), 403);

    expect(answer.body).toMatchObject({ code: C.OWN_SALARY });
    idOf(await correctSalary(other.id, WRONG));
  });

  it('twice at once ends at the last amount', async () => {
    const { member, payment } = await newPayment();
    const correctTo = (amount: number) => (tx: Parameters<Parameters<typeof inTransaction>[1]>[0]) =>
      app()
        .get<CorrectBookedAmountService>(SALARY_CORRECTIONS)
        .correct({ scope: tx, actorId: undefined }, payment.id, { amount, note: 'x' }, { key: newId(), bodyHash: 'b' });
    const first = await heldTransaction(kit, a().businessId, correctTo(0));
    const second = inTransaction(a().businessId, correctTo(5_000));
    await untilWaiting(kit);
    await first.commit();
    await second;

    expect(await paymentOf(member)).toMatchObject({
      ...{ amount: 5_000, corrections: [{ amount: -30_000 }, { amount: 5_000 }] },
    });
  });

  it.each([
    ['below 0', { amount: -1, note: 'x' }],
    ['without a note', { amount: 0 }],
  ])('%s is refused', async (_case, body) => {
    const { payment } = await newPayment();

    await refusedWithoutAWrite(() => correctSalary(payment.id, body), 422);
  });
});

describe('who may see and correct salary payments', () => {
  it('refuses a caller who is not signed in', async () => {
    const { payment } = await newPayment();
    await anonymously();

    await refusedWithoutAWrite(() => salaries(thisMonth()), 403);
    await refusedWithoutAWrite(() => correctSalary(payment.id, WRONG), 403);
  });

  it.each(SEES)('refuses the list to a member without %s', async (missing) => {
    await store().signInAsMember(
      a(),
      CORRECTS.filter((key) => key !== missing),
    );

    await refusedWithoutAWrite(() => salaries(thisMonth()), 403);
  });

  it.each(CORRECTS)('refuses a correction to a member without %s, and says no amount', async (missing) => {
    const { payment } = await newPayment(31_337);
    await store().signInAsMember(
      a(),
      CORRECTS.filter((key) => key !== missing),
    );

    const answer = await refusedWithoutAWrite(() => correctSalary(payment.id, WRONG), 403);

    expect(withoutGenerated(answer.text)).not.toMatch(/31337/);
  });

  it('refuses a member with every key on one store of two', async () => {
    const { payment } = await newPayment();
    await store().signInAsMember(a(), CORRECTS, [a().stores[0]]);

    await refusedWithoutAWrite(() => salaries(thisMonth()), 403);
    await refusedWithoutAWrite(() => correctSalary(payment.id, WRONG), 403);
  });

  it('takes a member who holds just what each needs', async () => {
    const { payment } = await newPayment();

    await store().signInAsMember(a(), SEES);
    expect((await salaries(thisMonth())).status).toBe(200);
    await store().signInAsMember(a(), CORRECTS);
    idOf(await correctSalary(payment.id, WRONG));
  });

  it("answers another business's payment as an unknown one, and lists none of it", async () => {
    const { member, payment } = await newPayment();
    await store().asOwner(b());

    const foreign = await refusedWithoutAWrite(() => correctSalary(payment.id, WRONG), 404);

    expect(foreign.body).toEqual((await correctSalary('9007199254740887', WRONG)).body);
    expect((await salaries(thisMonth())).text).not.toContain(member.memberId);
  });

  it.each(['2027-13', '2027-1', '2027-01-01', ''])('refuses the month "%s"', async (month) => {
    await store().asOwner(a());

    await refusedWithoutAWrite(() => salaries(month), 422);
  });

  it('refuses a body that does not say it is JSON', async () => {
    const path = R.salaryCorrection.replace(':id', '1');
    const headers = { 'Content-Type': 'text/plain' };

    expect((await store().restRaw('POST', path, new TextEncoder().encode('{}'), headers)).status).toBe(415);
  });
});
