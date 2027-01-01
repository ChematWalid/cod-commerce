import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { afterEach, expect, it, vi } from 'vitest';
import { DueSignals } from '../../infrastructure/dues/due.signals';
import { committingBus, recordedSignals } from '../fakes/signal-recorder';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const DUE = { kind: 'buyer-refund', dueId: '1', storeId: '5', codOrderId: '10', returnId: null } as const;

function booted() {
  const recorded = recordedSignals();
  const { bus, commit } = committingBus();
  const signals = new DueSignals(bus);
  signals.onApplicationBootstrap();
  return { signals, commit, ...recorded };
}

afterEach(() => {
  vi.restoreAllMocks();
});

it('counts an entry of a refund by its kind and logs its ids and amount, only after the commit', async () => {
  const { signals, commit, added, lines } = booted();
  const facts = { ...DUE, entryId: '2', entry: 'payment', amount: 200 } as const;

  await signals.recorded(SCOPE, facts);
  expect([added, lines]).toEqual([[], []]);
  commit();

  expect(added).toEqual([['finance_due_entries_total', 1, { kind: 'buyer-refund', entry: 'payment' }]]);
  expect(lines).toEqual([{ event: 'finance.due.entry_recorded', businessId: '9', ...facts }]);
});

it('logs a due opened by its ids, only after the commit, and counts no entry for it', async () => {
  const { signals, commit, added, lines } = booted();

  await signals.opened(SCOPE, DUE);
  expect(lines).toEqual([]);
  commit();

  expect(added).toEqual([]);
  expect(lines).toEqual([{ event: 'finance.due.opened', businessId: '9', ...DUE }]);
});

it('starts every entry a refund and a compensation can have at 0', () => {
  const { seeded, added } = booted();

  const expected = [
    ...['proposal', 'payment', 'correction', 'amount'].map((entry) => ({ kind: 'buyer-refund', entry })),
    ...['reversed', 'payment', 'correction', 'amount', 'given-back', 'kept'].map((entry) => ({
      ...{ kind: 'carrier-compensation', entry },
    })),
  ];
  expect(seeded).toEqual(expected.map((labels) => ['finance_due_entries_total', labels]));
  expect(added).toEqual([]);
});
