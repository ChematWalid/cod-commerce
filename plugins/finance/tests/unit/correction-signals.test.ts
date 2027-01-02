import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OtelCorrectionSignals } from '../../infrastructure/costs/correction.signals';
import { committingBus, recordedSignals } from '../fakes/signal-recorder';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const COUNTER = 'finance_corrections_total';

function booted() {
  const recorded = recordedSignals();
  const { bus, commit } = committingBus();
  const signals = new OtelCorrectionSignals(bus);
  signals.onApplicationBootstrap();
  return { signals, commit, ...recorded };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the signals of corrections', () => {
  it.each(['expense', 'salary', 'ad-spend'] as const)(
    'count a corrected %s and name it by its ids alone, only after the commit',
    async (kind) => {
      const { signals, commit, added, lines } = booted();
      const facts = { kind, aboutId: '7', correctionId: '8' };

      await signals.amountCorrected(SCOPE, facts);
      expect([added, lines]).toEqual([[], []]);
      commit();

      expect(added).toEqual([[COUNTER, 1, { kind }]]);
      expect(lines).toEqual([{ event: 'finance.expense.corrected', businessId: '9', ...facts }]);
    },
  );

  it('count a rate changed for a past day and name its day, only after the commit', async () => {
    const { signals, commit, added, lines } = booted();
    const facts = { rateId: '7', currency: 'USD', validFrom: '2026-12-01' } as const;

    await signals.pastRateChanged(SCOPE, facts);
    expect([added, lines]).toEqual([[], []]);
    commit();

    expect(added).toEqual([[COUNTER, 1, { kind: 'exchange-rate' }]]);
    expect(lines).toEqual([{ event: 'finance.rate.changed_in_past', businessId: '9', ...facts }]);
  });

  it('start every kind at 0, so that the first one is an increase', () => {
    expect(booted().seeded).toEqual(
      ['expense', 'salary', 'ad-spend', 'exchange-rate'].map((kind) => [COUNTER, { kind }]),
    );
  });
});
