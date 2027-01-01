import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { metrics } from '@opentelemetry/api';
import type { RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OtelCollectionSignals } from '../../infrastructure/collections/collection.signals';
import { committingBus, recordedSignals } from '../fakes/signal-recorder';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const FACTS = {
  ...{ collectionId: '1', carrierAccountId: '8', walletId: '7', orderCount: 3 },
  ...{ receivedAmount: 4_650, difference: -2_150 },
};
const VOIDED = { endId: '31', parcelId: '71', codOrderId: '10', carrierAccountId: '8' };

function booted() {
  const { bus, commit } = committingBus();
  const signals = new OtelCollectionSignals(bus);
  signals.onApplicationBootstrap();
  return { signals, commit, ...recordedSignals() };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the signals of payouts', () => {
  it.each(['recorded', 'opening-balance', 'undone'] as const)(
    'count one %s and log its ids and amounts, only after the commit',
    async (outcome) => {
      const { signals, commit, added, lines } = booted();

      await signals.done(SCOPE, outcome, FACTS);
      expect([added, lines]).toEqual([[], []]);
      commit();

      expect(added).toEqual([['finance_collections_total', 1, { outcome }]]);
      expect(lines).toEqual([{ event: `finance.collection.${outcome}`, businessId: '9', ...FACTS }]);
    },
  );

  it('count a refusal for changed cash at once, since its transaction rolls back', () => {
    const { signals, added, lines } = booted();

    signals.heldChanged(SCOPE, '8');

    expect(added).toEqual([['finance_collections_total', 1, { outcome: 'held-changed' }]]);
    expect(lines).toEqual([{ event: 'finance.collection.held-changed', businessId: '9', carrierAccountId: '8' }]);
  });

  it('count and log one refusal for orders whose end is not known, by their ids', () => {
    const { signals, added, lines } = booted();

    signals.parcelEndUnknown(SCOPE, ['7', '9']);

    expect(added).toEqual([['finance_collections_total', 1, { outcome: 'parcel-end-unknown' }]]);
    expect(lines).toEqual([
      { event: 'finance.collection.parcel-end-unknown', businessId: '9', codOrderIds: ['7', '9'] },
    ]);
  });

  it.each(['delivery.released', 'return_fee.reversed'] as const)(
    'log a %s by its ids, only after the commit',
    async (effect) => {
      const { signals, commit, lines } = booted();

      await signals.endVoided(SCOPE, effect, VOIDED);
      expect(lines).toEqual([]);
      commit();

      expect(lines).toEqual([{ event: `finance.${effect}`, businessId: '9', ...VOIDED }]);
    },
  );
});

describe('the time a payout takes', () => {
  it.each(['record', 'opening-balance', 'undo'] as const)(
    'is measured for one %s from its start to its commit',
    async (step) => {
      vi.useFakeTimers({ toFake: ['performance'] });
      const { signals, commit, timed } = booted();
      const work = () => {
        vi.advanceTimersByTime(1_500);
        return Promise.resolve({ id: '1', isNew: true });
      };

      expect(await signals.traced(SCOPE, step, work)).toEqual({ id: '1', isNew: true });
      expect(timed).toEqual([]);
      vi.advanceTimersByTime(500);
      commit();

      expect(timed).toEqual([['carrier_collection_duration_seconds', 2, { step }]]);
    },
  );

  it('leaves out a repeated request', async () => {
    const { signals, commit, timed } = booted();

    await signals.traced(SCOPE, 'record', () => Promise.resolve({ isNew: false }));
    commit();

    expect(timed).toEqual([]);
  });

  it('leaves out a refused request, and hands its failure through', async () => {
    const { signals, commit, timed } = booted();

    const refused = signals.traced(SCOPE, 'undo', () => Promise.reject(new Error('refused')));

    await expect(refused).rejects.toThrow('refused');
    commit();
    expect(timed).toEqual([]);
  });

  it('never fails a payout when the meter does', async () => {
    const { signals, commit } = booted();
    vi.spyOn(metrics, 'getMeter').mockImplementation(() => {
      throw new Error('meter');
    });

    await signals.traced(SCOPE, 'record', () => Promise.resolve({ isNew: true }));

    expect(commit).not.toThrow();
  });
});
