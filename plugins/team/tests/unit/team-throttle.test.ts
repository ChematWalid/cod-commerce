import {
  type LockoutStatus,
  RATE_LIMIT_POLICIES,
  type RateLimitDecision,
  RateLimitedError,
  RateLimiter,
  type RateLimitPolicy,
  type RateLimitPolicyName,
} from '@cod/plugin-rate-limit';
import { describe, expect, it } from 'vitest';
import { actorKeyOf, TeamThrottle } from '../../api/team-throttle';
import { ownerOfA } from '../fakes/invitation-world';

const NOT_LOCKED: LockoutStatus = { locked: false, retryAfterSeconds: 0 };

/** A limiter with no refill: each bucket allows its policy's capacity, then refuses. */
class CountingLimiter extends RateLimiter {
  private readonly spent = new Map<string, number>();

  consumeRule({ capacity }: RateLimitPolicy, bucket: string): Promise<RateLimitDecision> {
    const used = this.spent.get(bucket) ?? 0;
    if (used >= capacity) return Promise.resolve({ allowed: false, retryAfterSeconds: 60, exhausted: true });
    this.spent.set(bucket, used + 1);
    return Promise.resolve({ allowed: true, retryAfterSeconds: 0, exhausted: used + 1 >= capacity });
  }

  /** Gives one token back, never below zero taken. */
  refund(policy: RateLimitPolicyName, key: string): Promise<void> {
    const bucket = `${policy}:${key}`;
    this.spent.set(bucket, Math.max(0, (this.spent.get(bucket) ?? 0) - 1));
    return Promise.resolve();
  }

  /** Tokens taken from the bucket of `key` under `policy`. */
  tokensTaken(policy: RateLimitPolicyName, key: string): number {
    return this.spent.get(`${policy}:${key}`) ?? 0;
  }

  lockout(): Promise<LockoutStatus> {
    return Promise.resolve(NOT_LOCKED);
  }

  hold(): Promise<void> {
    return Promise.resolve();
  }

  isLocked(): Promise<LockoutStatus> {
    return Promise.resolve(NOT_LOCKED);
  }

  clearLockout(): Promise<void> {
    return Promise.resolve();
  }
}

describe('TeamThrottle.spendInvite', () => {
  it('refuses an administrator past its own budget without spending the business budget', async () => {
    // Arrange
    const limiter = new CountingLimiter();
    const throttle = new TeamThrottle(limiter);
    const actorCapacity = RATE_LIMIT_POLICIES['team-invite-actor'].capacity;
    for (let i = 0; i < actorCapacity; i += 1) await throttle.spendInvite(ownerOfA);
    const businessKey = ownerOfA.scope.businessId;
    const businessSpentBefore = limiter.tokensTaken('team-invite-business', businessKey);

    // Act
    const refused = throttle.spendInvite(ownerOfA);

    // Assert
    await expect(refused).rejects.toBeInstanceOf(RateLimitedError);
    expect(limiter.tokensTaken('team-invite-actor', actorKeyOf(ownerOfA))).toBe(actorCapacity);
    expect(limiter.tokensTaken('team-invite-business', businessKey)).toBe(businessSpentBefore);
  });
});
