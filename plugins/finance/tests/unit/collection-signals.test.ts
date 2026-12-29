import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OtelCollectionSignals } from '../../infrastructure/collections/collection.signals';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const FACTS = {
  ...{ collectionId: '1', carrierAccountId: '8', walletId: '7', orderCount: 3 },
  ...{ receivedAmount: 4_650, difference: -2_150 },
};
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
  const signals = new OtelCollectionSignals(bus);
  signals.onApplicationBootstrap();
  const commit = () => {
    pending.forEach(deliver);
  };
  return { signals, commit };
}

beforeEach(() => {
  added.length = 0;
  lines.length = 0;
  const createCounter = (name: string) => ({
    add: (value: number, on: Attributes) => added.push([name, value, on]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  vi.spyOn(Logger, 'info').mockImplementation((line) => {
    lines.push(JSON.parse(line));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the signals of payouts', () => {
  it.each(['recorded', 'opening-balance', 'undone'] as const)(
    'count one %s and log its ids and amounts, only after the commit',
    async (outcome) => {
      const { signals, commit } = booted();

      await signals.done(SCOPE, outcome, FACTS);
      expect([added, lines]).toEqual([[], []]);
      commit();

      expect(added).toEqual([['finance_collections_total', 1, { outcome }]]);
      expect(lines).toEqual([{ event: `finance.collection.${outcome}`, businessId: '9', ...FACTS }]);
    },
  );

  it('count a refusal for changed cash at once, since its transaction rolls back', () => {
    booted().signals.heldChanged(SCOPE, '8');

    expect(added).toEqual([['finance_collections_total', 1, { outcome: 'held-changed' }]]);
    expect(lines).toEqual([{ event: 'finance.collection.held-changed', businessId: '9', carrierAccountId: '8' }]);
  });

  it('count and log one refusal for orders whose end is not known, by their ids', () => {
    vi.spyOn(Logger, 'warn').mockImplementation((line) => {
      lines.push(JSON.parse(line));
    });

    booted().signals.parcelEndUnknown(SCOPE, ['7', '9']);

    expect(added).toEqual([['finance_collections_total', 1, { outcome: 'parcel-end-unknown' }]]);
    expect(lines).toEqual([
      { event: 'finance.collection.parcel-end-unknown', businessId: '9', codOrderIds: ['7', '9'] },
    ]);
  });

  it('hand the answer and the failure of traced work through', async () => {
    const { signals } = booted();

    expect(await signals.traced('record', () => Promise.resolve(7))).toBe(7);
    await expect(signals.traced('undo', () => Promise.reject(new Error('refused')))).rejects.toThrow('refused');
  });
});
