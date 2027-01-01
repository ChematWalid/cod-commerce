import type { PermissionKey } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, dayFromToday, idOf } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { refusalsKit } from './refusals-kit';

const kit = financeApiKit(979);
const { a, store, addExpense, changeExpense, stopExpense } = kit;
const { rent, add, expenseOf } = costsKit(kit);
const { refusedWithoutAWrite } = refusalsKit(kit);

const VIEW = 'finance.expenses.view';
const EDITS: readonly PermissionKey[] = [VIEW, 'finance.expenses.edit'];
const CORRECTS: readonly PermissionKey[] = [VIEW, 'finance.expenses.correct'];
const as = (keys: readonly PermissionKey[]) => store().signInAsMember(a(), keys);
const changesOf = (expenseId: string) =>
  kit.sql('SELECT kind, "fromDay"::text AS "fromDay" FROM expense_change WHERE "expenseId" = $1', [expenseId]);
const tape = { schedule: 'per-order', amount: 30 } as const;

beforeAll(async () => {
  await store().asOwner(a());
});

describe('changing days that are over', () => {
  it('another category: free before anything is booked, a correction after', async () => {
    await store().asOwner(a());
    const coming = await add({ schedule: 'monthly', startsOn: dayFromToday(3) });
    const booked = await add({ schedule: 'monthly' });
    const startsOn = (await expenseOf(booked)).startsOn;

    await as(EDITS);
    idOf(await changeExpense(coming, { category: 'calls' }), 200);
    await refusedWithoutAWrite(() => changeExpense(booked, { category: 'calls' }), 403);
    await as(CORRECTS);
    idOf(await changeExpense(booked, { category: 'calls' }), 200);

    expect(await changesOf(coming)).toEqual([]);
    expect(await changesOf(booked)).toEqual([{ kind: 'category', fromDay: startsOn }]);
  });

  it('a cost of each order that starts in the past needs the right to correct', async () => {
    const past = rent({ ...tape, startsOn: dayFromToday(-300) });
    await as([VIEW, 'finance.expenses.add']);
    await refusedWithoutAWrite(() => addExpense(past), 403);
    await as(['finance.expenses.add', 'finance.expenses.correct']);
    await refusedWithoutAWrite(() => addExpense(past), 403);

    await as(['finance.expenses.add', ...CORRECTS]);

    idOf(await addExpense(past));
  });

  it('ending a cost of each order last week needs it too, and is kept', async () => {
    await store().asOwner(a());
    const id = await add({ ...tape, startsOn: dayFromToday(-30) });

    await as(EDITS);
    await refusedWithoutAWrite(() => stopExpense(id, dayFromToday(-7)), 403);
    await as(CORRECTS);
    idOf(await stopExpense(id, dayFromToday(-7)), 200);

    expect(await changesOf(id)).toEqual([{ kind: 'ended-in-past', fromDay: dayFromToday(-6) }]);
  });
});
