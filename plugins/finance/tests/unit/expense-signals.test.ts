import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Span, SpanStatusCode, trace, type Tracer } from '@opentelemetry/api';
import type { RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidAmountError } from '../../domain/errors';
import { OtelExpenseSignals } from '../../infrastructure/costs/expense.signals';
import { committingBus, recordedSignals } from '../fakes/signal-recorder';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const COUNTER = 'finance_expenses_booked_total';

function booted() {
  const recorded = recordedSignals();
  const { bus, commit } = committingBus();
  const signals = new OtelExpenseSignals(bus);
  signals.onApplicationBootstrap();
  return { signals, commit, ...recorded };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the signals of booked costs', () => {
  it('count the days and name the cost by its id alone, only after the commit', async () => {
    const { signals, commit, added, lines } = booted();
    const expense = { expenseId: '7', schedule: 'weekly', days: 3 } as const;

    await signals.booked(SCOPE, expense);
    expect([added, lines]).toEqual([[], []]);
    commit();

    expect(added).toEqual([[COUNTER, 3, { schedule: 'weekly', outcome: 'booked' }]]);
    expect(lines).toEqual([{ event: 'finance.expense.booked', businessId: '9', ...expense }]);
  });

  it('count a failure at once, with the kind of fault', () => {
    const { signals, added, lines } = booted();

    signals.failed({ id: '7', businessId: '9', schedule: 'monthly' }, new InvalidAmountError());

    expect(added).toEqual([[COUNTER, 1, { schedule: 'monthly', outcome: 'failed' }]]);
    expect(lines).toEqual([
      {
        ...{ event: 'finance.expense.failed', businessId: '9', expenseId: '7', schedule: 'monthly' },
        failure: 'InvalidAmountError (finance.invalid-amount)',
      },
    ]);
  });

  it('put the daily booking in a span that ends marked when it fails', async () => {
    const { signals } = booted();
    const span = { setStatus: vi.fn(), end: vi.fn() };
    const names: string[] = [];
    vi.spyOn(trace, 'getTracer').mockReturnValue({
      startActiveSpan: (name: string, work: (active: Span) => unknown) => {
        names.push(name);
        return work(span as unknown as Span);
      },
    } as unknown as Tracer);

    expect(await signals.traced(() => Promise.resolve(3))).toBe(3);
    expect(span.setStatus).not.toHaveBeenCalled();
    await expect(signals.traced(() => Promise.reject(new InvalidAmountError()))).rejects.toThrow(InvalidAmountError);

    expect(names).toEqual(['finance.expenses.book_due', 'finance.expenses.book_due']);
    expect(span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
    expect(span.end).toHaveBeenCalledTimes(2);
  });

  it('start every failure at 0, so that the first one is an increase', () => {
    expect(booted().seeded).toEqual(
      ['once', 'weekly', 'monthly', 'yearly'].map((schedule) => [COUNTER, { schedule, outcome: 'failed' }]),
    );
  });
});
