import { describe, expect, it } from 'vitest';
import { ValkeyRateLimiter } from '../../infrastructure/valkey-rate-limiter';
import { ManualClock } from '../fakes/manual-clock';
import { ScriptedRedis } from '../fakes/scripted-redis';

describe('ValkeyRateLimiter hold', () => {
  it('keeps a hold across the switch, set before the outage or during it', async () => {
    // Arrange
    const clock = new ManualClock();
    const redis = new ScriptedRedis(clock.now);
    const limiter = new ValkeyRateLimiter(redis.asClient(), { logger: { error: () => undefined }, now: clock.now });
    await limiter.hold('before', 300);

    // Act
    redis.failing = true;
    await limiter.hold('during', 300);

    // Assert
    expect(await limiter.isLocked('before')).toEqual({ locked: true, retryAfterSeconds: 300 });
    redis.failing = false;
    expect(await limiter.isLocked('during')).toEqual({ locked: true, retryAfterSeconds: 300 });
  });
});
