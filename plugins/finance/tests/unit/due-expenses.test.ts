import { Logger, type Injector, type RuntimeVendureConfig } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComingExpensesService } from '../../application/costs/coming-expenses.service';
import { BookDueExpenses } from '../../application/costs/book-due-expenses.service';
import { ProcessDueExpensesService } from '../../application/costs/process-due-expenses.service';
import { EXPENSES_PROCESS_DUE_TASK_ID } from '../../domain/constants';
import type { NewExpense } from '../../domain/costs/expense';
import { monthEndsBetween, salariesLeft } from '../../domain/costs/salaries';
import type { DueExpense } from '../../domain/ports/due-expense-run.port';
import {
  configureExpensesProcessDue,
  expensesProcessDueTask,
} from '../../infrastructure/costs/expenses-process-due.task';
import { costWorld } from '../fakes/cost-world';
import { BUSINESS, CALLER } from '../fakes/wallet-world';

const NOW = new Date('2027-01-15T05:00:00Z');
const SCOPE = CALLER.scope;

function merchant() {
  const world = costWorld();
  const add = async (change: Partial<NewExpense> & { readonly amount?: number } = {}): Promise<string> => {
    const { amount = 20_000, ...expense } = change;
    const rent: NewExpense = {
      ...{ schedule: 'monthly', category: 'rent', name: 'Rent', walletId: null, startsOn: '2027-01-15' },
      ...{ storeId: null, productId: null },
      ...expense,
    };
    const id = await world.ports.expenses.insert(SCOPE, { ...rent, nextDueOn: rent.startsOn, actorId: 3 });
    await world.ports.expenses.setAmount(SCOPE, id, { amount, validFrom: rent.startsOn, actorId: 3 });
    return id;
  };
  return { ...world, add };
}

function dailyRun(perPage = 2) {
  const world = merchant();
  const failures: [string, unknown][] = [];
  const broken = new Set<string>();
  const business = { isActive: true };
  const spans: string[] = [];
  const traced = <T>(run: () => Promise<T>): Promise<T> => {
    spans.push('daily booking');
    return run();
  };
  const due = new BookDueExpenses(world.ports);
  const service = new ProcessDueExpensesService({
    pages: {
      after: (id, today) =>
        Promise.resolve(
          [...world.expenses.values()]
            .filter((one) => one.nextDueOn !== null && one.nextDueOn <= today && Number(one.id) > Number(id))
            .slice(0, perPage)
            .map(({ id: expenseId, schedule }): DueExpense => ({ id: expenseId, schedule, businessId: BUSINESS })),
        ),
    },
    transactions: { run: (_business, work) => work(SCOPE) },
    businesses: { isActive: () => Promise.resolve(business.isActive) },
    due: {
      book: (tx, id, today) => (broken.has(id) ? Promise.reject(new TypeError('odd')) : due.book(tx, id, today)),
    },
    signals: { failed: ({ id }, error) => failures.push([id, error]), traced },
  });
  return { ...world, service, failures, broken, business, spans };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the daily booking of costs', () => {
  it('books every cost that is due, page by page, and finds nothing a second time', async () => {
    const { add, service, charges, booked, spans } = dailyRun();
    for (let count = 0; count < 5; count += 1) await add();
    await add({ startsOn: '2027-01-16' });

    expect([await service.run(NOW), await service.run(NOW)]).toEqual([{ days: 5 }, { days: 0 }]);
    expect(charges).toHaveLength(5);
    expect(booked.map(({ days }) => days)).toEqual([1, 1, 1, 1, 1]);
    expect(spans).toHaveLength(2);
  });

  it('makes up every day it missed', async () => {
    const { add, service, charges } = dailyRun();
    await add({ schedule: 'weekly', startsOn: '2026-12-31' });

    await service.run(NOW);

    expect(charges.map(({ dueOn }) => dueOn)).toEqual(['2026-12-31', '2027-01-07', '2027-01-14']);
  });

  it('passes over a business that is not active, and makes up its days once it is again', async () => {
    const { add, service, charges, failures, business } = dailyRun();
    await add({ schedule: 'weekly', startsOn: '2026-12-31' });

    business.isActive = false;
    expect(await service.run(new Date('2027-01-08T05:00:00Z'))).toEqual({ days: 0 });
    expect([charges, failures]).toEqual([[], []]);

    business.isActive = true;
    await service.run(NOW);
    expect(charges.map(({ dueOn }) => dueOn)).toEqual(['2026-12-31', '2027-01-07', '2027-01-14']);
  });

  it('goes on after one it cannot book, tells it, and then fails', async () => {
    const { add, service, charges, failures, broken } = dailyRun();
    const [odd, fine] = [await add(), await add()];
    broken.add(odd);

    await expect(service.run(NOW)).rejects.toMatchObject({ code: 'finance.expenses-not-booked' });

    expect(failures).toEqual([[odd, expect.any(TypeError)]]);
    expect(charges.map(({ expenseId }) => expenseId)).toEqual([fine]);
    broken.clear();
    expect(await service.run(NOW)).toEqual({ days: 1 });
  });
});

describe('the task', () => {
  const run = async (service: Pick<ProcessDueExpensesService, 'run'>) => {
    const recordSuccess = vi.fn(() => Promise.resolve());
    const platform = { now: () => NOW.getTime(), recordSuccess };
    const injector = {
      get: (token: unknown) => (token === ProcessDueExpensesService ? service : platform),
    } as unknown as Injector;
    const answer: unknown = await expensesProcessDueTask.options.execute({ injector } as never).catch(() => 'failed');
    return { answer, heartbeats: recordSuccess.mock.calls.length };
  };

  it('moves its heartbeat only when every cost was booked', async () => {
    vi.spyOn(Logger, 'error').mockReturnValue(undefined);

    expect(await run({ run: () => Promise.resolve({ days: 2 }) })).toEqual({ answer: { days: 2 }, heartbeats: 1 });
    expect(await run({ run: () => Promise.reject(new Error('one')) })).toEqual({ answer: 'failed', heartbeats: 0 });
  });

  it('is registered once, at six in the morning in Algiers', () => {
    const config = { schedulerOptions: { tasks: [expensesProcessDueTask] } } as unknown as RuntimeVendureConfig;

    expect(configureExpensesProcessDue(config).schedulerOptions.tasks.map(({ id }) => id)).toEqual([
      EXPENSES_PROCESS_DUE_TASK_ID,
    ]);
    expect(expensesProcessDueTask.options.schedule).toBe('0 5 * * *');
  });
});

describe('what comes of the costs', () => {
  const SALARIES = [
    { memberId: '1', amount: 30_000 },
    { memberId: '2', amount: 40_000 },
  ];
  const forecast = (salaries: typeof SALARIES = []) => {
    const world = merchant();
    const { expenses, entries } = world.ports;
    const coming = new ComingExpensesService({
      ...{ expenses, entries, salaries: { ofActive: () => Promise.resolve(salaries) } },
    });
    const until = (lastDay: string) => coming.between(SCOPE, '2027-01-15', lastDay);
    const dueUntil = async (lastDay: string) => (await until(lastDay)).due;
    const addPaid = (change: Parameters<typeof world.add>[0]) => world.add({ walletId: '7', ...change });
    return { ...world, until, dueUntil, addPaid };
  };

  it('is each coming day of a cost, at the amount of that day, a day that was missed counting today', async () => {
    const { addPaid, dueUntil, ports } = forecast();
    const id = await addPaid({ startsOn: '2027-01-20' });
    await ports.expenses.setAmount(SCOPE, id, { amount: 22_000, validFrom: '2027-02-01', actorId: 3 });
    await addPaid({ name: 'Calls', category: 'calls', schedule: 'once', startsOn: '2027-01-12', amount: 500 });

    expect(await dueUntil('2027-02-14')).toEqual([
      { name: 'Calls', category: 'calls', dueOn: '2027-01-15', amount: 500 },
      { name: 'Rent', category: 'rent', dueOn: '2027-01-20', amount: 20_000 },
    ]);
    expect((await dueUntil('2027-04-15')).map(({ dueOn, amount }) => [dueOn, amount]).slice(1)).toEqual([
      ...[
        ['2027-01-20', 20_000],
        ['2027-02-20', 22_000],
        ['2027-03-20', 22_000],
      ],
    ]);
  });

  it('leaves out what no wallet pays, and says how much that is, missed days included', async () => {
    const { add, addPaid, until } = forecast();
    await add({ schedule: 'once', startsOn: '2027-01-12' });
    await add({ schedule: 'once', startsOn: '2027-02-20', amount: 900 });
    await addPaid({ schedule: 'once', startsOn: '2027-01-20', amount: 5_000 });

    const { due, withoutWallet } = await until('2027-02-14');

    expect(due.map(({ amount }) => amount)).toEqual([5_000]);
    expect(withoutWallet).toBe(20_000n);
  });

  it('ends with the cost', async () => {
    const { addPaid, dueUntil, ports } = forecast();
    const ending = await addPaid({ startsOn: '2027-01-20' });
    await ports.expenses.change(SCOPE, ending, { endsOn: '2027-02-10' });
    const stopped = await addPaid({ startsOn: '2027-01-20' });
    await ports.expenses.change(SCOPE, stopped, { endsOn: '2027-01-15', nextDueOn: null });

    expect((await dueUntil('2027-04-15')).map(({ dueOn }) => dueOn)).toEqual(['2027-01-20']);
  });

  it('is the salaries of every month on its last day, less what was paid of this one', async () => {
    const { until, dueUntil, salariesBooked } = forecast(SALARIES);
    salariesBooked.set('1', 30_000);

    expect(await until('2027-01-31')).toEqual({
      due: [{ name: null, category: 'salaries', dueOn: '2027-01-31', amount: 40_000 }],
      withoutWallet: 0n,
    });
    expect(await dueUntil('2027-01-30')).toEqual([]);
    expect((await dueUntil('2027-04-15')).map(({ dueOn, amount }) => [dueOn, amount])).toEqual([
      ...[
        ['2027-01-31', 40_000],
        ['2027-02-28', 70_000],
        ['2027-03-31', 70_000],
      ],
    ]);
    salariesBooked.set('1', 0);
    expect((await dueUntil('2027-02-14')).map(({ amount }) => amount)).toEqual([70_000]);
    salariesBooked.set('1', 30_000).set('2', 45_000);
    expect(await dueUntil('2027-02-14')).toEqual([]);
  });

  it('finds the last day of each month, also from that day on and across the year', () => {
    expect(monthEndsBetween('2027-11-30', '2028-02-29')).toEqual([
      ...['2027-11-30', '2027-12-31', '2028-01-31', '2028-02-29'],
    ]);
    expect(monthEndsBetween('2027-01-01', '2027-01-30')).toEqual([]);
  });

  it('takes nothing off one salary for another paid above it', () => {
    expect(salariesLeft(SALARIES, new Map([['1', 50_000]]))).toBe(40_000);
  });
});
