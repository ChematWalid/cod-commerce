import type { LockoutStatus, RateLimitDecision } from './decision';
import { RATE_LIMIT_POLICIES, type RateLimitPolicy, type RateLimitPolicyName } from './policies';

/**
 * The limiter other plugins use. An abstract class so it is also its own injection token.
 *
 * `consume` takes one token from the bucket of `key` under `policy`, `consumeRule` from one whose
 * rule is data (a carrier's catalogue rate, D5114); `refund` puts one back, never above the
 * policy's capacity, for a caller that takes the token before the work it guards and then finds the work
 * should not count (a correct password, RL-1). A lockout is a separate, doubling
 * penalty on a key (D29): `lockout` starts the next one, `isLocked` reads it, `clearLockout` forgets the
 * key's history (a correct login). `hold` locks a key for a time someone else decided (a carrier's `Retry-After`).
 */
export abstract class RateLimiter {
  consume(policy: RateLimitPolicyName, key: string): Promise<RateLimitDecision> {
    return this.consumeRule(RATE_LIMIT_POLICIES[policy], `${policy}:${key}`);
  }

  /** @param key names the bucket on its own, so it starts with a prefix that is no {@link RateLimitPolicyName}. */
  abstract consumeRule(rule: RateLimitPolicy, key: string): Promise<RateLimitDecision>;
  abstract refund(policy: RateLimitPolicyName, key: string): Promise<void>;
  abstract lockout(key: string): Promise<LockoutStatus>;
  /** Locks `key` for `seconds`; a hold or lockout that ends later stays. */
  abstract hold(key: string, seconds: number): Promise<void>;
  abstract isLocked(key: string): Promise<LockoutStatus>;
  abstract clearLockout(key: string): Promise<void>;
}
