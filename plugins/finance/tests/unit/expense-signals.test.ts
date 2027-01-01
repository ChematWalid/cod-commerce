import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidAmountError } from '../../domain/errors';
import { OtelExpenseSignals } from '../../infrastructure/costs/expense.signals';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const COUNTER = 'finance_expenses_booked_total';
const added: [string, number, Attributes][] = [];
const lines: unknown[] = [];

function booted() {
  const pending: VendureEvent[] = [];
  let deliver: (event: VendureEvent) => void = () => undefined;
  const bus = {
    ofType: () => ({
      subscribe: (handle: (event: VendureEvent) => void) => {
        deliver = handle;
      },
    }),
    publish: (event: VendureEvent) => Promise.resolve(pending.push(event)),
  } as unknown as EventBus;
  const signals = new OtelExpenseSignals(bus);
  signals.onApplicationBootstrap();
  const seeded = added.splice(0);
  return {
    ...{ signals, seeded },
    commit: () => {
      pending.forEach(deliver);
    },
  };
}

beforeEach(() => {
  added.length = 0;
  lines.length = 0;
  const createCounter = (name: string) => ({
    add: (value: number, on: Attributes) => added.push([name, value, on]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  const keep = (line: string): void => {
    lines.push(JSON.parse(line));
  };
  vi.spyOn(Logger, 'info').mockImplementation(keep);
  vi.spyOn(Logger, 'error').mockImplementation(keep);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the signals of booked costs', () => {
  it('count the days and name the cost by its id alone, only after the commit', async () => {
    const { signals, commit } = booted();
    const expense = { expenseId: '7', schedule: 'weekly', days: 3 } as const;

    await signals.booked(SCOPE, expense);
    expect([added, lines]).toEqual([[], []]);
    commit();

    expect(added).toEqual([[COUNTER, 3, { schedule: 'weekly', outcome: 'booked' }]]);
    expect(lines).toEqual([{ event: 'finance.expense.booked', businessId: '9', ...expense }]);
  });

  it('count a failure at once, with the kind of fault', () => {
    booted().signals.failed({ id: '7', businessId: '9', schedule: 'monthly' }, new InvalidAmountError());

    expect(added).toEqual([[COUNTER, 1, { schedule: 'monthly', outcome: 'failed' }]]);
    expect(lines).toEqual([
      {
        ...{ event: 'finance.expense.failed', businessId: '9', expenseId: '7', schedule: 'monthly' },
        failure: 'InvalidAmountError (finance.invalid-amount)',
      },
    ]);
  });

  it('start every failure at 0, so that the first one is an increase', () => {
    expect(booted().seeded).toEqual(
      ['once', 'weekly', 'monthly', 'yearly'].map((schedule) => [COUNTER, 0, { schedule, outcome: 'failed' }]),
    );
  });
});
