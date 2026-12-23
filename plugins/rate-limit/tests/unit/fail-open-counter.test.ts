import { type MeterProvider, metrics } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import { ValkeyRateLimiter } from '../../infrastructure/valkey-rate-limiter';
import { ManualClock } from '../fakes/manual-clock';
import { ScriptedRedis } from '../fakes/scripted-redis';

function harness(): { limiter: ValkeyRateLimiter; redis: ScriptedRedis; clock: ManualClock } {
  const clock = new ManualClock();
  const redis = new ScriptedRedis(clock.now);
  const limiter = new ValkeyRateLimiter(redis.asClient(), { logger: { error: () => undefined }, now: clock.now });
  return { limiter, redis, clock };
}

describe('ValkeyRateLimiter fail-open counter (#549)', () => {
  it('counts only a decision allowed without any limit, and a failing meter changes nothing', async () => {
    // Arrange
    const added: number[] = [];
    let broken = false;
    metrics.setGlobalMeterProvider({
      getMeter: () => ({
        createCounter: () => ({
          add: (value: number) => {
            if (broken) throw new Error('meter');
            added.push(value);
          },
        }),
      }),
    } as unknown as MeterProvider);
    const { limiter, redis } = harness();
    redis.failing = true;

    // Act
    await limiter.consumeRule({ capacity: 1, windowSeconds: 60, outage: 'open' }, 'a');
    await limiter.consumeRule({ capacity: 1, windowSeconds: 60, outage: 'in-process' }, 'b');
    broken = true;
    const decision = await limiter.consumeRule({ capacity: 1, windowSeconds: 60, outage: 'open' }, 'c');

    // Assert
    expect(added).toEqual([1]);
    expect(decision.allowed).toBe(true);
  });
});
