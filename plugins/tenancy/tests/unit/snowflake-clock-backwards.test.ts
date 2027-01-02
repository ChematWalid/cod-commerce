import { ClockMovedBackwardsError } from '@cod/shared';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKER_LEASE_TTL_MS } from '../../domain/constants';
import { ValkeySnowflakeGenerator } from '../../infrastructure/valkey-snowflake.generator';
import { LeaseValkey } from '../fakes/lease-valkey';

const WALL_START = 1_800_000_000_000;
const IDS_PER_MS = 50;
const SMALL_STEP_MS = 2000;
const TWO_MINUTES_MS = 120_000;

describe('ValkeySnowflakeGenerator after the wall clock steps back', () => {
  let monotonicMs: number;
  let wallMs: number;
  let valkey: LeaseValkey;

  beforeEach(() => {
    monotonicMs = 0;
    wallMs = WALL_START;
    valkey = new LeaseValkey(() => monotonicMs);
    vi.spyOn(Date, 'now').mockImplementation(() => wallMs);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const pass = (ms: number): void => {
    monotonicMs += ms;
    wallMs += ms;
  };

  const startProcess = async (): Promise<ValkeySnowflakeGenerator> => {
    const generator = new ValkeySnowflakeGenerator(valkey as unknown as Redis, { now: () => monotonicMs });
    await generator.onApplicationBootstrap();
    return generator;
  };

  const issueAt = (generator: ValkeySnowflakeGenerator, ms: number): string[] => {
    wallMs = ms;
    return Array.from({ length: IDS_PER_MS }, () => generator.next());
  };

  const stepBackAndLeaseAgain = async (generator: ValkeySnowflakeGenerator, ms: number): Promise<void> => {
    wallMs -= ms;
    expect(() => generator.next()).toThrow(ClockMovedBackwardsError);
    await vi.waitFor(() => {
      expect(generator.workerId).toBeDefined();
    });
  };

  const repeated = (before: readonly string[], after: readonly string[]): string[] =>
    after.filter((id) => before.includes(id));

  it('never issues an id it issued before the step', async () => {
    const generator = await startProcess();
    const before = [...issueAt(generator, WALL_START + 1), ...issueAt(generator, WALL_START + SMALL_STEP_MS)];

    await stepBackAndLeaseAgain(generator, SMALL_STEP_MS);
    const after = [...issueAt(generator, WALL_START + 1), ...issueAt(generator, WALL_START + SMALL_STEP_MS)];

    expect(repeated(before, after)).toEqual([]);
  });

  it('lets no other process repeat its ids after a step longer than the lease', async () => {
    const first = await startProcess();
    const before = issueAt(first, WALL_START + 1);
    await stepBackAndLeaseAgain(first, TWO_MINUTES_MS);
    pass(WORKER_LEASE_TTL_MS + 1);

    const second = await startProcess();
    const after = issueAt(second, WALL_START + 1);

    expect(repeated(before, after)).toEqual([]);
  });

  it('lets no other process repeat the ids of one that crashed before the step', async () => {
    const crashed = await startProcess();
    pass(WORKER_LEASE_TTL_MS / 2);
    await crashed.renew();
    const lastMs = wallMs + WORKER_LEASE_TTL_MS - 1;
    const before = issueAt(crashed, lastMs);
    monotonicMs += WORKER_LEASE_TTL_MS;
    wallMs = lastMs - TWO_MINUTES_MS;

    const successor = await startProcess();
    const after = issueAt(successor, lastMs);

    expect(repeated(before, after)).toEqual([]);
  });

  it('refuses ids when the clock steps back between the lease and the first id', async () => {
    const earlier = await startProcess();
    issueAt(earlier, WALL_START + 1);
    await earlier.onApplicationShutdown();
    wallMs = WALL_START + 2;
    const generator = await startProcess();
    expect(generator.workerId).toBe(0);

    wallMs = WALL_START - TWO_MINUTES_MS;

    expect(() => generator.next()).toThrow(ClockMovedBackwardsError);
  });

  it('takes the same worker id again after a clean restart', async () => {
    const generator = await startProcess();
    issueAt(generator, WALL_START + 1);
    await generator.onApplicationShutdown();
    pass(1);

    const restarted = await startProcess();

    expect(restarted.workerId).toBe(0);
  });

  it('takes one worker id when a clock step and the renewal timer both ask for a new one', async () => {
    const generator = await startProcess();
    issueAt(generator, WALL_START + 1);
    wallMs -= TWO_MINUTES_MS;
    expect(() => generator.next()).toThrow(ClockMovedBackwardsError);
    await Promise.all([generator.renew(), generator.renew()]);

    const other = await startProcess();

    expect([generator.workerId, other.workerId]).toEqual([1, 2]);
  });
});
