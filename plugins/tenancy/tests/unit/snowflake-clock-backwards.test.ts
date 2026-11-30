import { ClockMovedBackwardsError } from '@cod/shared';
import type { Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ValkeySnowflakeGenerator } from '../../infrastructure/valkey-snowflake.generator';

const WALL_START = 1_800_000_000_000;
const STEP_BACK_MS = 2000;
const IDS_BEFORE_THE_STEP = 50;

/** A Valkey with real `SET NX` and owner-checked `eval` semantics, so a released key can be taken again. */
class LeaseValkey {
  readonly keys = new Map<string, string>();

  set(key: string, value: string): Promise<'OK' | null> {
    if (this.keys.has(key)) return Promise.resolve(null);
    this.keys.set(key, value);
    return Promise.resolve('OK');
  }

  eval(script: string, _keyCount: number, key: string, owner: string): Promise<number> {
    if (this.keys.get(key) !== owner) return Promise.resolve(0);
    if (script.includes("'del'")) this.keys.delete(key);
    return Promise.resolve(1);
  }

  disconnect(): void {
    // Nothing to close.
  }
}

describe('ValkeySnowflakeGenerator after the wall clock steps back', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never issues an id it issued before the step', async () => {
    // Arrange
    const wall = vi.spyOn(Date, 'now').mockReturnValue(WALL_START);
    const generator = new ValkeySnowflakeGenerator(new LeaseValkey() as unknown as Redis, { now: () => 0 });
    await generator.onApplicationBootstrap();
    const issueAt = (ms: number): string[] => {
      wall.mockReturnValue(ms);
      return Array.from({ length: IDS_BEFORE_THE_STEP }, () => generator.next());
    };
    const before = new Set([...issueAt(WALL_START), ...issueAt(WALL_START + STEP_BACK_MS / 2)]);

    // Act: NTP steps the clock back, the generator throws and re-leases, then the clock runs over the same ms again
    wall.mockReturnValue(WALL_START - STEP_BACK_MS / 2);
    expect(() => generator.next()).toThrow(ClockMovedBackwardsError);
    await vi.waitFor(() => {
      expect(generator.workerId).toBeDefined();
    });
    const after = [...issueAt(WALL_START), ...issueAt(WALL_START + STEP_BACK_MS / 2)];

    // Assert
    expect(after.filter((id) => before.has(id))).toEqual([]);
    await generator.onApplicationShutdown();
  });
});
