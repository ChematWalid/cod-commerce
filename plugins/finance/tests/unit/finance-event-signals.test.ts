import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidAmountError } from '../../domain/errors';
import { FinanceEventSignals } from '../../infrastructure/finance-event.signals';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const DELIVERY: OutboxDelivery = {
  ...{ outboxId: '11', createdAt: '2026-12-28T10:00:00.000Z', businessId: '9', storeId: '5', aggregateId: '42' },
  ...{ topic: 'stock.movement_recorded', payload: { itemName: 'Kaftan', unitCost: 400 }, attempt: 1 },
  ...{ consumer: 'finance-stock-purchase', idempotencyKey: '11:finance-stock-purchase' },
};
const added: [string, number, Attributes][] = [];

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
  const signals = new FinanceEventSignals(bus);
  signals.onApplicationBootstrap();
  const commit = () => {
    pending.forEach(deliver);
  };
  return { signals, commit };
}

beforeEach(() => {
  added.length = 0;
  const createCounter = (name: string) => ({
    add: (value: number, on: Attributes) => added.push([name, value, on]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the events finance heard', () => {
  it('count once by source and outcome, only after the commit', async () => {
    const { signals, commit } = booted();

    await signals.handled(SCOPE, 'stock-purchase', 'posted');
    expect(added).toEqual([]);
    commit();

    expect(added).toEqual([['finance_events_total', 1, { source: 'stock-purchase', outcome: 'posted' }]]);
  });

  it('count a failure at once, and log it with ids and the kind of fault alone', () => {
    const logged = vi.spyOn(Logger, 'error').mockReturnValue(undefined);

    booted().signals.failed('stock-purchase', DELIVERY, new InvalidAmountError());

    expect(added).toEqual([['finance_events_total', 1, { source: 'stock-purchase', outcome: 'failed' }]]);
    expect(logged.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      {
        ...{ event: 'finance.event.failed', source: 'stock-purchase', topic: 'stock.movement_recorded' },
        ...{ businessId: '9', outboxId: '11', aggregateId: '42' },
        failure: 'InvalidAmountError (finance.invalid-amount)',
      },
    ]);
  });
});
