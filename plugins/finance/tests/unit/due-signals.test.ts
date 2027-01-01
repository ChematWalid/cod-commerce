import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, expect, it, vi } from 'vitest';
import { DueSignals } from '../../infrastructure/dues/due.signals';

afterEach(() => {
  vi.restoreAllMocks();
});

it('counts an entry of a refund by its kind and logs its ids and amount, only after the commit', async () => {
  const added: [string, number, Attributes][] = [];
  const createCounter = (name: string) => ({ add: (value: number, on: Attributes) => added.push([name, value, on]) });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  const info = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);
  let commit: (event: VendureEvent) => void = () => undefined;
  const publish = vi.fn<(event: VendureEvent) => Promise<void>>(() => Promise.resolve());
  const ofType = () => ({ subscribe: (handle: typeof commit) => (commit = handle) });
  const signals = new DueSignals({ ofType, publish } as unknown as EventBus);
  signals.onApplicationBootstrap();
  const ids = { dueId: '1', entryId: '2', storeId: '5', codOrderId: '10', returnId: null };
  const facts = { ...ids, kind: 'buyer-refund', entry: 'payment', amount: 200 } as const;

  await signals.recorded(new RequestTenantScope({} as RequestContext, toBusinessId('9')), facts);
  const beforeCommit = [...added];
  publish.mock.calls.forEach(([event]) => {
    commit(event);
  });

  expect(beforeCommit).toEqual([]);
  expect(added).toEqual([['finance_due_entries_total', 1, { kind: 'buyer-refund', entry: 'payment' }]]);
  expect(JSON.parse(String(info.mock.calls[0]?.[0]))).toEqual({
    event: 'finance.due_entry',
    businessId: '9',
    ...facts,
  });
});
