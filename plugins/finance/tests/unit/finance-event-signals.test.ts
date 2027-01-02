import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidAmountError } from '../../domain/errors';
import { FinanceEventSignals } from '../../infrastructure/finance-event.signals';
import { committingBus, recordedSignals } from '../fakes/signal-recorder';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const DELIVERY: OutboxDelivery = {
  ...{ outboxId: '11', createdAt: '2026-12-28T10:00:00.000Z', businessId: '9', storeId: '5', aggregateId: '42' },
  ...{ topic: 'stock.movement_recorded', payload: { itemName: 'Kaftan', unitCost: 400 }, attempt: 1 },
  ...{ consumer: 'finance-stock-purchase', idempotencyKey: '11:finance-stock-purchase' },
};

function booted() {
  const recorded = recordedSignals();
  const { bus, commit } = committingBus();
  const signals = new FinanceEventSignals(bus);
  signals.onApplicationBootstrap();
  return { signals, commit, ...recorded };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the events finance heard', () => {
  it('start every source and outcome at 0', () => {
    const { seeded, added } = booted();

    const sources = [
      ...['stock-purchase', 'stock-correction', 'refund-due', 'lost-parcel'],
      ...['return-fee', 'end-corrected', 'salary-paid'],
    ];
    const expected = sources.flatMap((source) =>
      ['posted', 'repeated', 'ignored', 'failed'].map((outcome) => ['finance_events_total', { source, outcome }]),
    );
    expect(seeded).toEqual(expected);
    expect(added).toEqual([]);
  });

  it('count once by source and outcome, only after the commit', async () => {
    const { signals, commit, added } = booted();

    await signals.handled(SCOPE, 'stock-purchase', 'posted');
    expect(added).toEqual([]);
    commit();

    expect(added).toEqual([['finance_events_total', 1, { source: 'stock-purchase', outcome: 'posted' }]]);
  });

  it('log a salary with its payment and how it ended alone, after the commit', async () => {
    const { signals, commit, lines } = booted();

    await signals.handled(SCOPE, 'salary-paid', 'posted', '61');
    expect(lines).toEqual([]);
    commit();

    expect(lines).toEqual([{ event: 'finance.salary.handled', businessId: '9', paymentId: '61', outcome: 'posted' }]);
  });

  it('log nothing of a salary that failed but ids and the kind of fault', () => {
    const { signals, lines } = booted();
    const payload = { amount: 31_337, memberId: '71', paymentId: '61' };

    signals.failed('salary-paid', { ...DELIVERY, topic: 'salary.paid', payload }, new Error('31337 refused'));

    expect(lines).toHaveLength(1);
    expect(JSON.stringify(lines)).not.toContain('31337');
  });

  it('count a failure at once, and log it with ids and the kind of fault alone', () => {
    const { signals, added, lines } = booted();

    signals.failed('stock-purchase', DELIVERY, new InvalidAmountError());

    expect(added).toEqual([['finance_events_total', 1, { source: 'stock-purchase', outcome: 'failed' }]]);
    expect(lines).toEqual([
      {
        ...{ event: 'finance.event.failed', source: 'stock-purchase', topic: 'stock.movement_recorded' },
        ...{ businessId: '9', outboxId: '11', aggregateId: '42' },
        failure: 'InvalidAmountError (finance.invalid-amount)',
      },
    ]);
  });
});
