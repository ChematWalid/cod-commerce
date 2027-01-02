import { FailFastValkey, type ValkeyLogger } from '@cod/shared/valkey';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import {
  KEY_PREFIX,
  LOCKOUT_GROWTH_FACTOR,
  LOCKOUT_INITIAL_SECONDS,
  LOCKOUT_MAX_SECONDS,
  LOCKOUT_MEMORY_SECONDS,
  MS_PER_SECOND,
} from '../domain/constants';
import { ALLOWED, type LockoutStatus, NOT_LOCKED, type RateLimitDecision } from '../domain/decision';
import { RATE_LIMIT_POLICIES, type RateLimitPolicy, type RateLimitPolicyName } from '../domain/policies';
import { RateLimiter } from '../domain/rate-limiter';
import { countFailOpen } from './fail-open-counter';
import { InProcessBucket } from './in-process-bucket';
import type { LimiterRedis } from './limiter-redis';

const LOCK_PREFIX = `${KEY_PREFIX}:lockout`;
const LOCK_LEVEL_PREFIX = `${KEY_PREFIX}:lockout-level`;
const PTTL_NO_KEY = -2;
const NO_EXPIRY = -1;

/** Options of {@link ValkeyRateLimiter}; all default to the production values. */
export interface ValkeyRateLimiterOptions {
  readonly logger: ValkeyLogger;
  readonly now?: () => number;
  /**
   * Tests only: the clock the token-bucket script reads instead of Valkey's `TIME`. Production leaves it unset,
   * so every api process refills by the same clock (RL-5).
   */
  readonly bucketClock?: () => number;
  readonly fallback?: InProcessBucket;
}

/**
 * Token buckets and lockouts in Valkey, one atomic script per decision. While Valkey is unreachable each policy
 * does what it declares (D31): `in-process` policies keep limiting from memory, `open` ones allow. Every
 * failure is logged (rate-limited) and Valkey is retried after a short back-off ({@link FailFastValkey}).
 *
 * Lockouts survive the switch both ways on this process (RL-2). Every lockout Valkey reports is mirrored in
 * memory and honoured from there while Valkey is unreachable. A lockout made in memory during an outage is
 * still honoured once Valkey is back, until it ends or the key is cleared, and keeps doubling from the last
 * length Valkey reported. Lockout checks ask Valkey even inside the outage window. While Valkey answers, the
 * mirror is not read, so a lockout cleared by another process (a correct login there) is cleared here too.
 * A clear made during an outage is replayed in Valkey once it answers.
 */
export class ValkeyRateLimiter extends RateLimiter implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly now: () => number;
  private readonly fallback: InProcessBucket;
  /** Lockouts Valkey reported, read only while Valkey is unreachable. */
  private readonly valkeyLockouts: InProcessBucket;
  /** Keys cleared while Valkey was unreachable, still to delete there. */
  private readonly pendingClears = new Set<string>();
  private readonly valkey: FailFastValkey<LimiterRedis>;

  constructor(
    redis: LimiterRedis,
    private readonly options: ValkeyRateLimiterOptions,
  ) {
    super();
    this.now = options.now ?? Date.now;
    this.fallback = options.fallback ?? new InProcessBucket(this.now);
    this.valkeyLockouts = new InProcessBucket(this.now);
    this.valkey = new FailFastValkey(redis, {
      consequence: 'Valkey unavailable, limiting from memory or failing open per policy',
      logger: options.logger,
      now: this.now,
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    countFailOpen(0);
    await this.valkey.waitForStart();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.valkey.close();
  }

  async consumeRule(rule: RateLimitPolicy, key: string): Promise<RateLimitDecision> {
    const fromValkey = await this.valkey.run(async (redis) => {
      const [allowed, retryAfterSeconds, exhausted] = await redis.rlTokenBucket(...this.bucketArgs(rule, key));
      return { allowed: allowed === 1, retryAfterSeconds, exhausted: exhausted === 1 };
    });
    if (fromValkey !== undefined) {
      return fromValkey;
    }
    if (rule.outage === 'in-process') return this.fallback.consumeRule(rule, key);
    countFailOpen(1);
    return ALLOWED;
  }

  /**
   * Puts one token back, atomically and never above capacity. While Valkey is unreachable an `in-process`
   * policy gives it back in memory: a token taken in Valkey just before the outage is then returned to a
   * bucket that may still be full, so the refund is lost, which errs on the side of limiting.
   */
  async refund(policy: RateLimitPolicyName, key: string): Promise<void> {
    const rule = RATE_LIMIT_POLICIES[policy];
    const refunded = await this.valkey.run((redis) => redis.rlRefund(...this.bucketArgs(rule, `${policy}:${key}`)));
    if (refunded === undefined && rule.outage === 'in-process') {
      this.fallback.refund(policy, key);
    }
  }

  /** The bucket script arguments: key, capacity, window in ms and, in tests only, the clock. */
  private bucketArgs(rule: RateLimitPolicy, key: string): [string, number, number, ...number[]] {
    return [
      `${KEY_PREFIX}:${key}`,
      rule.capacity,
      rule.windowSeconds * MS_PER_SECOND,
      ...(this.options.bucketClock === undefined ? [] : [this.options.bucketClock()]),
    ];
  }

  async lockout(key: string): Promise<LockoutStatus> {
    const seconds = await this.valkey.run((redis) =>
      redis.rlLockout(
        `${LOCK_PREFIX}:${key}`,
        `${LOCK_LEVEL_PREFIX}:${key}`,
        LOCKOUT_INITIAL_SECONDS,
        LOCKOUT_MAX_SECONDS,
        LOCKOUT_MEMORY_SECONDS,
        LOCKOUT_GROWTH_FACTOR,
      ),
    );
    if (seconds === undefined) {
      // Keep doubling from the last lockout Valkey reported, not from 60 s.
      return this.fallback.lockout(key, this.valkeyLockouts.lastLockoutSeconds(key));
    }
    this.valkeyLockouts.holdLockout(key, seconds);
    return { locked: true, retryAfterSeconds: seconds };
  }

  /** Extends first, then sets: a hold that ends between the two commands is still replaced. */
  async hold(key: string, seconds: number): Promise<void> {
    const lockKey = `${LOCK_PREFIX}:${key}`;
    const held = await this.valkey.runDuringBackOff(async (redis) => {
      await redis.expire(lockKey, seconds, 'GT');
      await redis.set(lockKey, '1', 'EX', seconds, 'NX');
      return true;
    });
    (held === undefined ? this.fallback : this.valkeyLockouts).holdLockout(key, seconds);
  }

  /**
   * Locked when Valkey holds a lockout, or when one was made in memory during an outage; while Valkey is
   * unreachable, the lockouts it last reported count too. The longer wait wins.
   */
  async isLocked(key: string): Promise<LockoutStatus> {
    await this.replayPendingClears();
    const fromValkey = (await this.lockoutInValkey(key)) ?? this.valkeyLockouts.isLocked(key);
    const fromOutage = this.fallback.isLocked(key);
    return fromOutage.retryAfterSeconds > fromValkey.retryAfterSeconds ? fromOutage : fromValkey;
  }

  /**
   * The lockout Valkey holds for `key`, mirrored into memory; `undefined` when Valkey is unavailable. It asks
   * Valkey even inside the outage window: a lockout another process set must not lapse for 2 s after one
   * failed call here (RL-2). The cost is bounded: with no offline queue, a call to a down Valkey fails at once,
   * and a hung one within the command timeout.
   */
  private async lockoutInValkey(key: string): Promise<LockoutStatus | undefined> {
    const remainingMs = await this.valkey.runDuringBackOff((redis) => redis.pttl(`${LOCK_PREFIX}:${key}`));
    if (remainingMs === undefined) {
      return undefined;
    }
    if (remainingMs === PTTL_NO_KEY || remainingMs === NO_EXPIRY) {
      this.valkeyLockouts.clearLockout(key);
      return NOT_LOCKED;
    }
    const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / MS_PER_SECOND));
    this.valkeyLockouts.holdLockout(key, retryAfterSeconds);
    return { locked: true, retryAfterSeconds };
  }

  /** Forgets the key everywhere; a clear Valkey could not take is replayed once it answers again. */
  async clearLockout(key: string): Promise<void> {
    this.fallback.clearLockout(key);
    this.valkeyLockouts.clearLockout(key);
    this.pendingClears.add(key);
    await this.replayPendingClears();
  }

  /** Deletes, in Valkey, the lockouts cleared while it was unreachable; stops at the first failure. */
  private async replayPendingClears(): Promise<void> {
    for (const key of this.pendingClears) {
      const deleted = await this.valkey.run((redis) =>
        redis.del(`${LOCK_PREFIX}:${key}`, `${LOCK_LEVEL_PREFIX}:${key}`),
      );
      if (deleted === undefined) {
        return;
      }
      this.pendingClears.delete(key);
    }
  }
}
