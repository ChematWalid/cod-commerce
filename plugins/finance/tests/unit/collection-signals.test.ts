import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { metrics, type Span, SpanStatusCode, trace, type Tracer } from '@opentelemetry/api';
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
  const recorded = recordedSignals();
  const { bus, commit } = committingBus();
  const signals = new OtelCollectionSignals(bus);
  signals.onApplicationBootstrap();
  return { signals, commit, ...recorded };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the signals of payouts', () => {
  it('start every outcome at 0, so that the first payout after a start is seen', () => {
    const { seeded, added } = booted();

    expect(seeded).toEqual(
      ['recorded', 'opening-balance', 'undone', 'held-changed', 'parcel-end-unknown'].map((outcome) => [
        'finance_collections_total',
        { outcome },
      ]),
    );
    expect(added).toEqual([]);
  });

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

function tracedSpans() {
  const ended: { readonly name: string; readonly status: unknown }[] = [];
  const startActiveSpan = (name: string, work: (span: Span) => unknown) => {
    let status: unknown;
    const span = {
      setStatus: (set: unknown) => {
        status = set;
      },
      end: () => ended.push({ name, status }),
    };
    return work(span as unknown as Span);
  };
  vi.spyOn(trace, 'getTracer').mockReturnValue({ startActiveSpan } as unknown as Tracer);
  return ended;
}

describe('the span of a payout', () => {
  it.each([
    ['record', 'finance.collection.record'],
    ['opening-balance', 'finance.collection.opening-balance'],
    ['undo', 'finance.collection.undo'],
  ] as const)('of one %s is named %s, and ends without a fault', async (step, name) => {
    const { signals } = booted();
    const ended = tracedSpans();

    await signals.traced(SCOPE, step, () => Promise.resolve({ isNew: true }));

    expect(ended).toEqual([{ name, status: undefined }]);
  });

  it('ends marked as an error when the payout is refused', async () => {
    const { signals } = booted();
    const ended = tracedSpans();

    const refused = signals.traced(SCOPE, 'record', () => Promise.reject(new Error('refused')));

    await expect(refused).rejects.toThrow('refused');
    expect(ended).toEqual([{ name: 'finance.collection.record', status: { code: SpanStatusCode.ERROR } }]);
  });
});
