import { LRUCache } from 'lru-cache';
import { LOCKOUT_MEMORY_SECONDS, MS_PER_SECOND } from '../domain/constants';
import type { LockoutStatus, RateLimitDecision } from '../domain/decision';
import { NOT_LOCKED } from '../domain/decision';
import { nextLockoutSeconds } from '../domain/lockout';
import { RATE_LIMIT_POLICIES, type RateLimitPolicy, type RateLimitPolicyName } from '../domain/policies';
import { type BucketState, idleExpiryMs, returnToken, takeToken } from '../domain/token-bucket';

/** Most buckets and lockouts kept in memory; above it, the least recently used go first. */
const DEFAULT_MAX_ENTRIES = 10_000;

interface StoredLockout {
  readonly lockedUntilMs: number;
  readonly durationSeconds: number;
  readonly forgetAtMs: number;
}

/**
 * The limiter's memory-only form: the fallback while Valkey is unreachable (D31). Same policies and the same
 * token arithmetic as the Valkey script, but per process, so a deployment of N api processes allows up to
 * N times the limit during an outage.
 */
export class InProcessBucket {
  private readonly buckets: LRUCache<string, BucketState>;
  private readonly lockouts: LRUCache<string, StoredLockout>;

  constructor(
    private readonly now: () => number = Date.now,
    maxEntries: number = DEFAULT_MAX_ENTRIES,
  ) {
    // Each entry gets its own ttl on set, and an expired one reads as absent.
    const options = { max: maxEntries, ttlResolution: 0, perf: { now } };
    this.buckets = new LRUCache(options);
    this.lockouts = new LRUCache(options);
  }

  /** Buckets and lockouts currently held. */
  get size(): number {
    return this.buckets.size + this.lockouts.size;
  }

  /** Takes one token from the bucket of `key` under `policy`. */
  consume(policy: RateLimitPolicyName, key: string): RateLimitDecision {
    return this.consumeRule(RATE_LIMIT_POLICIES[policy], `${policy}:${key}`);
  }

  /** Takes one token from the bucket `key`, which `rule` sizes. */
  consumeRule(rule: RateLimitPolicy, key: string): RateLimitDecision {
    const { decision, state } = takeToken(this.buckets.get(key), rule, this.now());
    this.buckets.set(key, state, { ttl: idleExpiryMs(rule) });
    return decision;
  }

  /** Puts one token back in the bucket of `key` under `policy`, never above its capacity. */
  refund(policy: RateLimitPolicyName, key: string): void {
    const nowMs = this.now();
    const definition = RATE_LIMIT_POLICIES[policy];
    const bucketKey = `${policy}:${key}`;
    const state = returnToken(this.buckets.get(bucketKey), definition, nowMs);
    if (state === undefined) {
      return;
    }
    this.buckets.set(bucketKey, state, { ttl: idleExpiryMs(definition) });
  }

  /**
   * Locks `key` out for twice as long as its previous lockout, 60 s for the first.
   *
   * @param knownPreviousSeconds a previous lockout's length known from elsewhere (Valkey), if longer.
   */
  lockout(key: string, knownPreviousSeconds = 0): LockoutStatus {
    const nowMs = this.now();
    const durationSeconds = nextLockoutSeconds(Math.max(this.lastLockoutSeconds(key), knownPreviousSeconds));
    const lockedUntilMs = nowMs + durationSeconds * MS_PER_SECOND;
    const forgetAtMs = lockedUntilMs + LOCKOUT_MEMORY_SECONDS * MS_PER_SECOND;
    this.lockouts.set(key, { lockedUntilMs, durationSeconds, forgetAtMs }, { ttl: forgetAtMs - nowMs });
    return { locked: true, retryAfterSeconds: durationSeconds };
  }

  /** The length of the key's last lockout while it is still remembered, else 0. */
  lastLockoutSeconds(key: string): number {
    const previous = this.lockouts.get(key);
    return previous !== undefined && previous.forgetAtMs > this.now() ? previous.durationSeconds : 0;
  }

  /**
   * Records a lockout decided elsewhere (in Valkey) that ends `remainingSeconds` from now, so it still holds
   * here if Valkey becomes unreachable. Never shortens a lockout this process already holds.
   */
  holdLockout(key: string, remainingSeconds: number): void {
    const nowMs = this.now();
    const previous = this.lockouts.get(key);
    const lockedUntilMs = Math.max(previous?.lockedUntilMs ?? 0, nowMs + remainingSeconds * MS_PER_SECOND);
    const forgetAtMs = lockedUntilMs + LOCKOUT_MEMORY_SECONDS * MS_PER_SECOND;
    const longest = Math.max(previous?.durationSeconds ?? 0, remainingSeconds);
    this.lockouts.set(key, { lockedUntilMs, durationSeconds: longest, forgetAtMs }, { ttl: forgetAtMs - nowMs });
  }

  /** Whether `key` is locked out now, and for how many more seconds. */
  isLocked(key: string): LockoutStatus {
    const lockout = this.lockouts.get(key);
    const remainingMs = (lockout?.lockedUntilMs ?? 0) - this.now();
    if (remainingMs <= 0) {
      return NOT_LOCKED;
    }
    return { locked: true, retryAfterSeconds: Math.ceil(remainingMs / MS_PER_SECOND) };
  }

  /** Forgets the lockout and its history. */
  clearLockout(key: string): void {
    this.lockouts.delete(key);
  }
}
