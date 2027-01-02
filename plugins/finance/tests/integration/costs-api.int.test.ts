import { randomUUID } from 'node:crypto';
import { type ExpenseEntriesView, FINANCE_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { BookDueExpenses } from '../../application/costs/book-due-expenses.service';
import { costsKit, dayFromToday, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { refusalsKit } from './refusals-kit';

const kit = financeApiKit(975);
const { a, b, store, holding, made, entriesOf, addExpense, changeExpense, stopExpense } = kit;
const { rent, add, expenseOf, bookedOf, productIn } = costsKit(kit);
const { refusedWithoutAWrite } = refusalsKit(kit);

beforeEach(async () => {
  await store().asOwner(a());
});

describe('a new cost', () => {
  it('due today is booked at once, with one entry of its wallet that carries its id', async () => {
    const walletId = await holding(50_000);

    const id = await add({ amount: 5_000, walletId });

    const booked = await bookedOf(id);
    expect(booked).toMatchObject([{ dueOn: today(), amount: 5_000, bookedAmount: 5_000, walletId, corrections: [] }]);
    expect((await entriesOf(walletId)).slice(1)).toMatchObject([
      { type: 'expense', amount: '-5000', groupId: booked[0]?.id },
    ]);
    expect(await expenseOf(id)).toMatchObject({ isEnded: true, nextDueOn: null, amount: 5_000 });
  });

  it('paid from no wallet moves none', async () => {
    const before = await kit.sql('SELECT id FROM wallet_transaction');

    expect(await bookedOf(await add())).toHaveLength(1);
    expect(await kit.sql('SELECT id FROM wallet_transaction')).toHaveLength(before.length);
  });

  it('sent twice, or twice at once, is one cost', async () => {
    const walletId = await holding(50_000);
    const body = rent({ walletId, idempotencyKey: randomUUID() });

    const answers = [...(await Promise.all([addExpense(body), addExpense(body)])), await addExpense(body)];

    expect(new Set(answers.map((answer) => idOf(answer))).size).toBe(1);
    expect(await entriesOf(walletId)).toHaveLength(2);
  });

  it('that started two months ago books each month on its own day', async () => {
    const walletId = await holding(100_000);
    const startsOn = `${dayFromToday(-62).slice(0, 7)}-01`;

    const id = await add({ schedule: 'monthly', startsOn, walletId });

    const days = (await bookedOf(id)).map(({ dueOn }) => dueOn);
    expect(days.length).toBeGreaterThanOrEqual(3);
    expect(days.every((day) => day.endsWith('-01'))).toBe(true);
    expect((await entriesOf(walletId)).slice(1)).toHaveLength(days.length);
  });

  it('that falls due again takes back "no fixed costs"', async () => {
    idOf(await kit.changeSettings({ returnFee: 250 }), 200);
    await kit.sql('UPDATE finance_settings SET "hasNoFixedCosts" = true WHERE "businessId" = $1', [a().businessId]);

    await add({ schedule: 'yearly' });

    expect(
      await kit.sql('SELECT "hasNoFixedCosts" FROM finance_settings WHERE "businessId" = $1', [a().businessId]),
    ).toEqual([{ hasNoFixedCosts: false }]);
  });

  it.each([
    ['a category the team books', { category: 'salaries' }, C.INVALID_INPUT],
    ['an unknown category', { category: 'yachts' }, C.INVALID_INPUT],
    ['an amount of 0', { amount: 0 }, C.INVALID_INPUT],
    ['a fraction', { amount: 1.5 }, C.INVALID_INPUT],
    ['a start 367 days back', { startsOn: dayFromToday(-367) }, C.EXPENSE_START_TOO_OLD],
  ])('with %s is refused', async (_case, change, code) => {
    const answer = await refusedWithoutAWrite(() => addExpense(rent(change)), 422);

    expect(answer.body).toMatchObject({ code });
  });

  it('is refused a wallet in dollars', async () => {
    const walletId = await made({ currency: 'USD' });

    const answer = await refusedWithoutAWrite(() => addExpense(rent({ walletId })), 422);

    expect(answer.body).toMatchObject({ code: C.CURRENCY_MISMATCH });
  });

  it('names a product of its own store only', async () => {
    const own = await productIn(a(), a().stores[0]);
    const other = await productIn(a(), a().stores[1]);
    const theirs = await productIn(b(), b().stores[0]);
    await store().asOwner(a());
    const storeId = a().stores[0].id;

    const wrongStore = await refusedWithoutAWrite(() => addExpense(rent({ storeId, productId: other })), 422);
    const foreign = await refusedWithoutAWrite(() => addExpense(rent({ storeId, productId: theirs })), 404);

    expect(wrongStore.body).toMatchObject({ code: C.PRODUCT_OF_ANOTHER_STORE });
    expect(foreign.body).toMatchObject({ code: C.PRODUCT_NOT_FOUND });
    expect(await expenseOf(await add({ storeId, productId: own }))).toMatchObject({ storeId, productId: own });
  });
});

describe('the category of a cost', () => {
  it('is kept by its key, which no label changes', async () => {
    const id = await add();

    expect((await expenseOf(id)).category).toBe('rent');
    expect(await kit.sql('SELECT category FROM expense WHERE id = $1', [id])).toEqual([{ category: 'rent' }]);
  });
});

describe('the amount of a cost', () => {
  it('is booked each day as it was set for that day', async () => {
    const walletId = await holding(50_000);
    const id = await add({ schedule: 'weekly', walletId });
    idOf(await changeExpense(id, { amount: 22_000, validFrom: dayFromToday(7) }), 200);

    const book = () =>
      kit.inTransaction(a().businessId, (tx) => kit.app().get(BookDueExpenses).book(tx, id, dayFromToday(14)));

    expect([await book(), await book()]).toEqual([2, 0]);
    expect((await bookedOf(id)).map(({ dueOn, amount }) => [dueOn, amount])).toEqual([
      [dayFromToday(14), 22_000],
      [dayFromToday(7), 22_000],
      [today(), 20_000],
    ]);
    expect((await expenseOf(id)).nextDueOn).toBe(dayFromToday(21));
  });

  it('counts from its day, and the days before keep theirs', async () => {
    const id = await add({ schedule: 'weekly', startsOn: dayFromToday(0) });

    idOf(await changeExpense(id, { amount: 22_000, validFrom: dayFromToday(7) }), 200);

    expect(await expenseOf(id)).toMatchObject({
      amount: 22_000,
      amounts: [
        { amount: 22_000, validFrom: dayFromToday(7) },
        { amount: 20_000, validFrom: today() },
      ],
    });
    expect(await bookedOf(id)).toMatchObject([{ amount: 20_000 }]);
  });

  it('of a day already booked is refused', async () => {
    const id = await add({ schedule: 'weekly' });

    const answer = await refusedWithoutAWrite(() => changeExpense(id, { amount: 1, validFrom: today() }), 422);

    expect(answer.body).toMatchObject({ code: C.EXPENSE_DAY_OUT_OF_RANGE });
  });

  it('set twice for one day is the later one', async () => {
    const id = await add({ schedule: 'weekly' });
    const validFrom = dayFromToday(7);

    for (const amount of [1_000, 2_000]) idOf(await changeExpense(id, { amount, validFrom }), 200);

    expect((await expenseOf(id)).amount).toBe(2_000);
  });
});

describe('stopping a cost', () => {
  it('leaves nothing to fall due, and nothing more to change', async () => {
    const id = await add({ schedule: 'weekly' });

    idOf(await stopExpense(id, today()), 200);

    expect(await expenseOf(id)).toMatchObject({ endsOn: today(), nextDueOn: null, isEnded: true });
    const again = await refusedWithoutAWrite(() => stopExpense(id, dayFromToday(3)), 409);
    expect(again.body).toMatchObject({ code: C.EXPENSE_ENDED });
  });

  it('in the past is refused for one that is booked', async () => {
    const id = await add({ schedule: 'weekly' });

    const answer = await refusedWithoutAWrite(() => stopExpense(id, dayFromToday(-1)), 422);

    expect(answer.body).toMatchObject({ code: C.EXPENSE_STOP_IN_PAST });
  });
});

describe('the lists of costs', () => {
  it('page through every cost once, the latest start first, and every booked day within the dates asked', async () => {
    for (const startsOn of [dayFromToday(-3), today(), dayFromToday(-3)]) await add({ startsOn });

    const seen: string[] = [];
    let cursor: string | null | undefined;
    do {
      const { body, text } = await kit.expenses({ limit: '2', ...(cursor ? { cursor } : {}) });
      const page = body as { rows: { id: string; startsOn: string }[]; nextCursor: string | null };
      expect(page.rows, text).not.toEqual([]);
      seen.push(...page.rows.map(({ id, startsOn }) => `${startsOn} ${id.padStart(20, '0')}`));
      cursor = page.nextCursor;
    } while (cursor);

    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual([...seen].sort().reverse());
    const old = (await kit.expenseEntries({ to: dayFromToday(-3), from: dayFromToday(-3) })).body;
    const { rows } = old as { rows: { dueOn: string }[] };
    expect(new Set(rows.map(({ dueOn }) => dueOn))).toEqual(new Set([dayFromToday(-3)]));
  });

  it('keeps to the history of one cost, page after page and within days, under its name', async () => {
    const weekly = await add({ name: 'Cleaning', schedule: 'weekly', startsOn: dayFromToday(-14) });
    await add({ name: 'Other', startsOn: dayFromToday(-7) });
    const historyOf = async (query: Readonly<Record<string, string>>) =>
      (await kit.expenseEntries({ expenseId: weekly, ...query })).body as ExpenseEntriesView;
    const daysIn = ({ rows }: ExpenseEntriesView) => rows.map((row) => (row.kind === 'cost' ? row.dueOn : row.month));

    const first = await historyOf({ limit: '2' });
    const second = await historyOf({ limit: '2', cursor: first.nextCursor ?? '' });
    const oneDay = await historyOf({ from: dayFromToday(-7), to: dayFromToday(-7) });

    expect([first, second, oneDay].map(daysIn)).toEqual([
      [today(), dayFromToday(-7)],
      [dayFromToday(-14)],
      [dayFromToday(-7)],
    ]);
    expect([first.costName, second.costName, second.nextCursor]).toEqual(['Cleaning', 'Cleaning', null]);
  });

  it('has an empty history, under its name, for a cost that never fell due', async () => {
    const later = await add({ name: 'Later', startsOn: dayFromToday(20) });

    const { status, body } = await kit.expenseEntries({ expenseId: later });

    expect([status, body]).toEqual([200, { rows: [], nextCursor: null, members: {}, costName: 'Later' }]);
  });
});
