import { type MeterProvider, metrics } from '@opentelemetry/api';
import type { Injector } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ConsistencyCheckReader } from '../../infrastructure/consistency-check.reader';
import { consistencyCheckTask } from '../../infrastructure/consistency-check.task';
import { PackUnitsReader } from '../../infrastructure/pack-units.reader';
import { OrderOpsPlugin } from '../../order-ops.plugin';

const NO_PAIRS = () => Promise.resolve([]);

const run = async (packs: Partial<PackUnitsReader>, pairsAfter: () => Promise<never[]> = NO_PAIRS) => {
  const recordSuccess = vi.fn(() => Promise.resolve());
  const fakes = new Map<unknown, unknown>([
    [ConsistencyCheckReader, { pairsAfter }],
    [PackUnitsReader, packs],
  ]);
  const platform = { now: () => 0, recordSuccess };
  const injector = { get: (token: unknown) => fakes.get(token) ?? platform } as unknown as Injector;
  const answer: unknown = await consistencyCheckTask.options.execute({ injector } as never).catch(() => 'failed');
  return { answer, heartbeats: recordSuccess.mock.calls.length };
};

describe('the count of drifted orders', () => {
  it('starts at 0 with the process, so that what the first check finds shows as an increase', () => {
    const added: unknown[] = [];
    const createCounter = (name: string) => ({ add: (value: number) => added.push([name, value]) });
    metrics.setGlobalMeterProvider({ getMeter: () => ({ createCounter }) } as unknown as MeterProvider);

    new OrderOpsPlugin().onApplicationBootstrap();

    expect(added).toEqual([['order_read_model_drift_total', 0]]);
  });
});

describe('the nightly order check', () => {
  it('compares the states and the units in packs, then moves its heartbeat', async () => {
    const storesAfter = () => Promise.resolve([]);

    expect(await run({ storesAfter })).toEqual({
      answer: { scanned: 0, drifted: 0, packUnitsMismatched: 0 },
      heartbeats: 1,
    });
  });

  it('leaves its heartbeat when the packs could not be read, so that the stall alerts', async () => {
    const storesAfter = () => Promise.reject(new Error('timeout'));

    expect(await run({ storesAfter })).toEqual({ answer: 'failed', heartbeats: 0 });
  });

  it('still checks the packs when the states could not be read, and fails', async () => {
    const storesAfter = vi.fn(() => Promise.resolve([]));

    const night = await run({ storesAfter }, () => Promise.reject(new Error('timeout')));

    expect(night).toEqual({ answer: 'failed', heartbeats: 0 });
    expect(storesAfter).toHaveBeenCalledOnce();
  });
});
