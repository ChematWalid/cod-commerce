import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AddedExpense, AddExpenseService } from '../../application/costs/add-expense.service';
import { BookDueExpenses } from '../../application/costs/book-due-expenses.service';
import { ChangeExpenseService, type ExpenseChanges } from '../../application/costs/change-expense.service';
import type { ChangeRight, RequireRight } from '../../domain/costs/expense';
import { costWorld } from '../fakes/cost-world';
import { BUSINESS, CALLER, newRequest } from '../fakes/wallet-world';

const NOW = new Date('2027-01-15T09:00:00Z');
const TX = { businessId: BUSINESS };
const only =
  (...held: readonly ChangeRight[]): RequireRight<ChangeRight> =>
  (...anyOf) => {
    if (!anyOf.some((right) => held.includes(right))) throw new Error(`may not ${anyOf.join(' or ')}`);
  };

function desk() {
  const world = costWorld();
  const due = new BookDueExpenses(world.ports);
  const adding = new AddExpenseService(world.ports, due);
  const changing = new ChangeExpenseService(world.ports);
  const walletId = world.wallets.add();
  const rent: AddedExpense = {
    ...{ schedule: 'monthly', category: 'rent', name: 'Rent', amount: 20_000, startsOn: '2027-01-15' },
    ...{ storeId: null, productId: null, walletId },
  };
  const add = async (change: Partial<AddedExpense> = {}, right = only('edit'), request = newRequest()) =>
    (await adding.add(CALLER, { ...rent, ...change }, request, right)).id;
  const change = (id: string, changes: Omit<ExpenseChanges, 'id'>, right = only('edit', 'pay')) =>
    changing.change(CALLER, { ...changes, id }, newRequest(), right);
  const stop = (id: string, lastDay: string, right = only('edit', 'pay')) =>
    changing.stop(CALLER, { id, endsOn: lastDay }, newRequest(), right);
  return { ...world, due, walletId, add, change, stop };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('adding a cost', () => {
  it('books what is due today and takes it from its wallet, the two tied together', async () => {
    const { add, charges, wallets, walletId, expenseOf } = desk();

    const id = await add({ storeId: '5' });

    expect(charges).toMatchObject([{ expenseId: id, dueOn: '2027-01-15', amount: 20_000, walletId }]);
    expect(wallets.entries).toMatchObject([
      { type: 'expense', amount: -20_000, walletId, groupId: charges[0]?.id, occurredAt: NOW, storeId: '5' },
    ]);
    expect(expenseOf(id).nextDueOn).toBe('2027-02-15');
    expect(wallets.activity).toEqual([['expense-added', id]]);
  });

  it('books every day since it started, each on its own day', async () => {
    const { add, charges, wallets } = desk();

    await add({ startsOn: '2026-11-30' });

    expect(charges.map(({ dueOn }) => dueOn)).toEqual(['2026-11-30', '2026-12-30']);
    expect(wallets.entries.map(({ occurredAt }) => occurredAt.toISOString())).toEqual([
      ...['2026-11-29T23:00:00.000Z', '2026-12-29T23:00:00.000Z'],
    ]);
  });

  it('moves no wallet when it is not paid from one, and books nothing before its day', async () => {
    const { add, charges, wallets, expenseOf } = desk();

    await add({ walletId: null });
    const coming = await add({ schedule: 'once', startsOn: '2027-01-16' });

    expect(wallets.entries).toEqual([]);
    expect(charges).toHaveLength(1);
    expect(expenseOf(coming).nextDueOn).toBe('2027-01-16');
  });

  it('is one cost for one request sent twice', async () => {
    const { add, charges, expenses } = desk();
    const request = newRequest();

    const ids = [await add({}, only('edit'), request), await add({}, only('edit'), request)];

    expect(new Set(ids).size).toBe(1);
    expect([charges.length, expenses.size]).toEqual([1, 1]);
  });

  it.each([
    [C.EXPENSE_START_TOO_OLD, { startsOn: '2026-01-13' }],
    [C.STORE_NOT_FOUND, { storeId: '9' }],
    [C.PRODUCT_OF_ANOTHER_STORE, { storeId: '6', productId: '50' }],
    [C.PRODUCT_NOT_FOUND, { storeId: '5', productId: '51' }],
    [C.WALLET_NOT_FOUND, { walletId: '9' }],
  ])('is refused with %s for %j', async (code, change) => {
    const { add, expenses } = desk();

    await expect(add(change)).rejects.toMatchObject({ code });
    expect(expenses.size).toBe(0);
  });

  it('starts at most 366 days back', async () => {
    await expect(desk().add({ schedule: 'once', startsOn: '2026-01-14' })).resolves.toEqual(expect.any(String));
  });

  it('needs an open wallet in DZD even when nothing is booked yet', async () => {
    const { add, wallets } = desk();
    const [dollars, archived] = [wallets.add({ currency: 'USD' }), wallets.add({ archivedAt: new Date(0) })];

    await expect(add({ walletId: dollars, startsOn: '2027-02-01' })).rejects.toMatchObject({
      code: C.CURRENCY_MISMATCH,
    });
    await expect(add({ walletId: archived, startsOn: '2027-02-01' })).rejects.toMatchObject({
      code: C.WALLET_ARCHIVED,
    });
  });

  it('of each order books nothing, and needs the right to correct to start in the past', async () => {
    const { add, charges } = desk();
    const tape = { schedule: 'per-order', walletId: null } as const;

    await add(tape);
    await expect(add({ ...tape, startsOn: '2027-01-14' })).rejects.toThrow('may not correct');
    await add({ ...tape, startsOn: '2027-01-14' }, only('correct'));

    expect(charges).toEqual([]);
  });

  it('takes back "I have none" when it falls due again and again', async () => {
    const { add, settings } = desk();

    await add({ schedule: 'once' });
    expect(settings.hasNoFixedCosts).toBe(true);
    await add();

    expect(settings.hasNoFixedCosts).toBe(false);
  });
});

describe('booking what is due', () => {
  it('books each day once, at the amount of that day', async () => {
    const { add, change, due, charges, expenseOf } = desk();
    const id = await add();
    await change(id, { dated: { amount: 22_000, validFrom: '2027-02-15' } });

    const booked = [await due.book(TX, id, '2027-03-15'), await due.book(TX, id, '2027-03-15')];

    expect(booked).toEqual([2, 0]);
    expect(charges.map(({ dueOn, amount }) => [dueOn, amount])).toEqual([
      ...[
        ['2027-01-15', 20_000],
        ['2027-02-15', 22_000],
        ['2027-03-15', 22_000],
      ],
    ]);
    expect(expenseOf(id).nextDueOn).toBe('2027-04-15');
  });

  it('stops after the last day, and books one due on it', async () => {
    const { add, stop, due, charges, expenseOf } = desk();
    const id = await add();
    await stop(id, '2027-02-15');

    await due.book(TX, id, '2027-06-01');

    expect(charges.map(({ dueOn }) => dueOn)).toEqual(['2027-01-15', '2027-02-15']);
    expect(expenseOf(id).nextDueOn).toBeNull();
  });
});

describe('changing a cost', () => {
  it('refuses an amount from a day already booked', async () => {
    const { add, change, amounts } = desk();
    const id = await add();

    await expect(change(id, { dated: { amount: 1, validFrom: '2027-01-15' } })).rejects.toMatchObject({
      code: C.EXPENSE_DAY_OUT_OF_RANGE,
    });
    expect(amounts).toHaveLength(1);
  });

  it('keeps the day from which another category changes what was booked', async () => {
    const { add, change, changes, expenseOf } = desk();
    const id = await add();

    await expect(change(id, { category: 'calls' })).rejects.toThrow('may not correct');
    await change(id, { category: 'calls' }, only('correct'));

    expect(expenseOf(id).category).toBe('calls');
    expect(changes).toEqual([{ kind: 'category', fromDay: '2027-01-15' }]);
  });

  it('notes nothing while the cost was never booked', async () => {
    const { add, change, changes } = desk();

    await change(await add({ startsOn: '2027-02-01' }), { category: 'calls' });

    expect(changes).toEqual([]);
  });

  it('renames with the right to edit only', async () => {
    const { add, change, expenseOf } = desk();
    const id = await add();

    await expect(change(id, { name: 'Office' }, only('correct'))).rejects.toThrow('may not edit');
    await change(id, { name: 'Office' });

    expect(expenseOf(id).name).toBe('Office');
  });

  it('takes what comes from another wallet, or from none', async () => {
    const { add, change, expenseOf, wallets } = desk();
    const [id, other] = [await add(), wallets.add()];

    await change(id, { walletId: other });
    expect(expenseOf(id).walletId).toBe(other);
    await change(id, { walletId: null });
    expect(expenseOf(id).walletId).toBeNull();
  });

  it('takes no wallet for a cost of each order', async () => {
    const { add, change, walletId } = desk();
    const id = await add({ schedule: 'per-order', walletId: null });

    await expect(change(id, { walletId })).rejects.toMatchObject({ code: C.INVALID_INPUT });
  });

  it('needs a cost of the business', async () => {
    await expect(desk().change('999', { name: 'Office' })).rejects.toMatchObject({ code: C.EXPENSE_NOT_FOUND });
  });
});

describe('a cost paid from a wallet', () => {
  it('keeps its amount, wallet and end from who may not record what wallets pay', async () => {
    const { add, change, stop, expenses, amounts, wallets } = desk();
    const [id, other] = [await add(), wallets.add()];
    const before = JSON.stringify([[...expenses], amounts]);
    const edits = only('edit', 'correct');

    for (const changes of [
      { dated: { amount: 1, validFrom: '2027-01-16' } },
      { walletId: null },
      { walletId: other },
    ] satisfies Omit<ExpenseChanges, 'id'>[]) {
      await expect(change(id, changes, edits)).rejects.toThrow('may not pay');
    }
    await expect(stop(id, '2027-01-20', edits)).rejects.toThrow('may not pay');

    expect(JSON.stringify([[...expenses], amounts])).toBe(before);
    await change(id, { name: 'Office', category: 'calls' }, edits);
  });

  it('is what one without a wallet becomes only with that right', async () => {
    const { add, change, stop, walletId } = desk();
    const id = await add({ walletId: null });
    const edits = only('edit');

    await expect(change(id, { walletId }, edits)).rejects.toThrow('may not pay');
    await change(id, { dated: { amount: 1, validFrom: '2027-01-16' } }, edits);
    await stop(id, '2027-01-20', edits);
  });
});

describe('stopping a cost', () => {
  it('leaves nothing to fall due after the last day', async () => {
    const { add, stop, expenseOf, changes, wallets } = desk();
    const id = await add();

    await stop(id, '2027-01-20');

    expect(expenseOf(id)).toMatchObject({ endsOn: '2027-01-20', nextDueOn: null });
    expect(changes).toEqual([]);
    expect(wallets.activity.at(-1)).toEqual(['expense-stopped', id]);
  });

  it('of each order in the past keeps the first day it changes', async () => {
    const { add, stop, changes } = desk();
    const id = await add({ schedule: 'per-order', walletId: null, startsOn: '2027-01-01' }, only('correct'));

    await expect(stop(id, '2027-01-08')).rejects.toThrow('may not correct');
    await stop(id, '2027-01-08', only('correct'));

    expect(changes).toEqual([{ kind: 'ended-in-past', fromDay: '2027-01-09' }]);
  });
});
