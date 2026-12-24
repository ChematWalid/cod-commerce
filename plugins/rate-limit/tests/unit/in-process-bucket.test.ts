import { describe, expect, it } from 'vitest';
import { InProcessBucket } from '../../infrastructure/in-process-bucket';
import { describeLimiterContract } from '../fakes/limiter-contract';
import { ManualClock } from '../fakes/manual-clock';

let counter = 0;

describeLimiterContract('InProcessBucket', () => {
  const clock = new ManualClock();
  const bucket = new InProcessBucket(clock.now);
  return {
    clock,
    uniqueKey: () => `key-${String(counter++)}`,
    limiter: {
      consume: (policy, key) => Promise.resolve(bucket.consume(policy, key)),
      consumeRule: (rule, key) => Promise.resolve(bucket.consumeRule(rule, key)),
      refund: (policy, key) => {
        bucket.refund(policy, key);
        return Promise.resolve();
      },
      lockout: (key) => Promise.resolve(bucket.lockout(key)),
      hold: (key, seconds) => {
        bucket.holdLockout(key, seconds);
        return Promise.resolve();
      },
      isLocked: (key) => Promise.resolve(bucket.isLocked(key)),
      clearLockout: (key) => {
        bucket.clearLockout(key);
        return Promise.resolve();
      },
    },
  };
});

describe('InProcessBucket', () => {
  it('lets a lockout end and starts the next one at twice the length while it is remembered', () => {
    // Arrange
    const clock = new ManualClock();
    const bucket = new InProcessBucket(clock.now);
    bucket.lockout('pair');

    // Act
    clock.advanceSeconds(61);
    const afterExpiry = bucket.isLocked('pair');
    const next = bucket.lockout('pair');

    // Assert
    expect(afterExpiry.locked).toBe(false);
    expect(next.retryAfterSeconds).toBe(120);
  });

  it('forgets a lockout history an hour after the lockout ended', () => {
    // Arrange
    const clock = new ManualClock();
    const bucket = new InProcessBucket(clock.now);
    bucket.lockout('pair');

    // Act
    clock.advanceSeconds(60 + 3600 + 1);

    // Assert
    expect(bucket.lockout('pair').retryAfterSeconds).toBe(60);
  });

  it('drops an idle bucket once its window has passed', () => {
    // Arrange
    const clock = new ManualClock();
    const bucket = new InProcessBucket(clock.now);
    bucket.consume('login-ip', 'ip');

    // Act
    clock.advanceSeconds(24 * 3600);
    bucket.refund('login-ip', 'ip');

    // Assert
    expect(bucket.size).toBe(0);
  });

  it('stays bounded when many distinct keys arrive', () => {
    // Arrange
    const clock = new ManualClock();
    const bucket = new InProcessBucket(clock.now, 100);

    // Act
    for (let i = 0; i < 1000; i += 1) {
      bucket.consume('login-ip', `ip-${String(i)}`);
    }

    // Assert
    expect(bucket.size).toBeLessThanOrEqual(100);
  });
});
