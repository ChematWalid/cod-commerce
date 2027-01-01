import type { PermissionKey } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { ChangeExpenseService } from '../../application/costs/change-expense.service';
import { costsKit, dayFromToday, idOf } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';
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

describe('a cost paid from a wallet', () => {
  it('changes its amount, wallet or end only for who may record what wallets pay', async () => {
    await store().asOwner(a());
    const walletId = await kit.holding(50_000);
    const paid = await add({ schedule: 'monthly', walletId });
    const unpaid = await add({ schedule: 'monthly' });
    const changes = [
      (id: string) => changeExpense(id, { amount: 1, validFrom: dayFromToday(1) }),
      (id: string) => changeExpense(id, { walletId: null }),
      (id: string) => stopExpense(id, dayFromToday(40)),
    ];

    await as(EDITS);
    for (const change of changes) {
      await refusedWithoutAWrite(() => change(paid), 403);
      idOf(await change(unpaid), 200);
    }
    await refusedWithoutAWrite(() => changeExpense(unpaid, { walletId }), 403);
    idOf(await changeExpense(paid, { name: 'Office' }), 200);

    await as([...EDITS, 'finance.entries.record']);
    for (const change of changes) idOf(await change(paid), 200);
  });
});

describe('a cost that gets a wallet while it is edited', () => {
  it('keeps its amount from an editor who waited and may not record what wallets pay', async () => {
    await store().asOwner(a());
    const walletId = await kit.holding(50_000);
    const id = await add({ schedule: 'monthly' });
    await as(EDITS);

    const linking = await heldTransaction(kit, a().businessId, (tx) =>
      kit
        .app()
        .get(ChangeExpenseService)
        .change(
          { scope: tx, actorId: undefined },
          { id, walletId },
          { key: kit.newId(), bodyHash: 'b' },
          () => undefined,
        ),
    );
    const editing = changeExpense(id, { amount: 1, validFrom: dayFromToday(1) });
    await untilWaiting(kit);
    await linking.commit();

    expect((await editing).status).toBe(403);
    expect(await expenseOf(id)).toMatchObject({ walletId, amounts: [{ amount: 20_000 }] });
  });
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
