import { FailFastValkey, failFastRedis, type ValkeyLogger } from '@cod/shared/valkey';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { PlatformClock } from '../domain/clock.port';
import { VALKEY_COMMAND_TIMEOUT_MS } from '../domain/constants';
import {
  BREAKER_ADMIT_SCRIPT,
  BREAKER_FAILURE_SCRIPT,
  BREAKER_PROBE_RELEASE_SCRIPT,
  BREAKER_PROBE_SUCCESS_SCRIPT,
} from './breaker-scripts';
import { SEMAPHORE_ACQUIRE_SCRIPT } from './semaphore-scripts';

/** The custom commands {@link createPlatformRedis} defines on the client. */
export interface PlatformRedis extends Redis {
  semAcquire(key: string, nowMs: number, limit: number, leaseMs: number, token: string): Promise<number>;
  cbAdmit(key: string, nowMs: number, openMs: number, probeLeaseMs: number, token: string): Promise<[number, number]>;
  cbProbeSucceeded(recordKey: string, failuresKey: string, probeToken: string): Promise<number>;
  cbProbeReleased(recordKey: string, probeToken: string): Promise<number>;
  cbFailure(
    recordKey: string,
    failuresKey: string,
    nowMs: number,
    /** The probe's token, or '' for a call made while the breaker was closed. */
    probeToken: string,
    threshold: number,
    windowMs: number,
    token: string,
    recordTtlMs: number,
  ): Promise<number>;
}

/** Options of {@link PlatformValkey}. */
export interface PlatformValkeyOptions {
  readonly logger: ValkeyLogger;
  readonly clock: PlatformClock;
}

export function createPlatformRedis(url: string): PlatformRedis {
  const redis = failFastRedis(url, { name: 'platform-jobs', timeoutMs: VALKEY_COMMAND_TIMEOUT_MS });
  redis.defineCommand('semAcquire', { numberOfKeys: 1, lua: SEMAPHORE_ACQUIRE_SCRIPT });
  redis.defineCommand('cbAdmit', { numberOfKeys: 1, lua: BREAKER_ADMIT_SCRIPT });
  redis.defineCommand('cbProbeSucceeded', { numberOfKeys: 2, lua: BREAKER_PROBE_SUCCESS_SCRIPT });
  redis.defineCommand('cbProbeReleased', { numberOfKeys: 1, lua: BREAKER_PROBE_RELEASE_SCRIPT });
  redis.defineCommand('cbFailure', { numberOfKeys: 2, lua: BREAKER_FAILURE_SCRIPT });
  return redis as PlatformRedis;
}

/**
 * The semaphore's and the breaker's way to Valkey. A failed command answers `undefined`, which they read as
 * "fail open": system-design §10 accepts losing their state, and an outage must not stop work (D103). Faults are
 * logged at most every 30 s, and Valkey is not asked again for 2 s after one, except for cleanup commands.
 */
export class PlatformValkey implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly valkey: FailFastValkey<PlatformRedis>;

  constructor(redis: PlatformRedis, { logger, clock }: PlatformValkeyOptions) {
    this.valkey = new FailFastValkey(redis, {
      consequence: 'Valkey unavailable, business semaphores and circuit breakers fail open',
      logger,
      now: () => clock.now(),
    });
  }

  onApplicationBootstrap(): Promise<void> {
    return this.valkey.waitForStart();
  }

  onApplicationShutdown(): Promise<void> {
    return this.valkey.close();
  }

  run<T>(command: (redis: PlatformRedis) => Promise<T>): Promise<T | undefined> {
    return this.valkey.run(command);
  }

  /**
   * Runs a command that undoes or settles state the caller already holds (a lease release, a probe's outcome),
   * even during the back-off: skipping it would leave a lease counting for 10 min or a probe lease for 60 s.
   */
  runCleanup<T>(command: (redis: PlatformRedis) => Promise<T>): Promise<T | undefined> {
    return this.valkey.runDuringBackOff(command);
  }
}
