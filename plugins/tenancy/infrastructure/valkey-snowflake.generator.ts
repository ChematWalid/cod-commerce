import { randomUUID } from 'node:crypto';
import { ClockMovedBackwardsError, LEASED_WORKER_ID_MAX, type Snowflake, SnowflakeGenerator } from '@cod/shared';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { Redis } from 'ioredis';
import { WORKER_LEASE_RENEW_MS, WORKER_LEASE_TTL_MS, workerLeaseKey, workerUsedUntilKey } from '../domain/constants';
import { IdGeneratorNotReadyError, NoWorkerIdAvailableError } from '../domain/errors';
import type { IdGeneratorPort } from '../domain/ports/id-generator.port';
import type { TenancySignalsPort } from '../domain/ports/tenancy-signals.port';
import { faultLine } from './error-class';
import { OtelTenancySignals } from './tenancy.signals';

const LOG_CONTEXT = 'ValkeySnowflakeGenerator';

/** The default lease clock: monotonic, so an NTP step of the wall clock cannot move the lease expiry. */
export const monotonicNow = (): number => performance.now();

const ACQUIRE_IF_FREE_AND_UNUSED = `
local usedUntil = redis.call('get', KEYS[2])
if usedUntil and tonumber(usedUntil) >= tonumber(ARGV[3]) then return 0 end
if not redis.call('set', KEYS[1], ARGV[1], 'PX', ARGV[2], 'NX') then return 0 end
redis.call('set', KEYS[2], ARGV[4])
return 1`;

const RENEW_IF_OWNED = `
if redis.call('get', KEYS[1]) ~= ARGV[1] then return 0 end
local usedUntil = redis.call('get', KEYS[2])
if not usedUntil or tonumber(usedUntil) < tonumber(ARGV[3]) then redis.call('set', KEYS[2], ARGV[3]) end
return redis.call('pexpire', KEYS[1], ARGV[2])`;

const RELEASE_IF_OWNED = `
if redis.call('get', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('set', KEYS[2], ARGV[2])
return redis.call('del', KEYS[1])`;

const KEYS_PER_WORKER = 2;
const TAKEN = 1;

/** Which worker ids an instance may use. */
export interface WorkerIdOptions {
  readonly firstWorkerId?: number;
  readonly lastWorkerId?: number;
  /** Uses this id without a lease: tests and scripts only, from the reserved range. */
  readonly pinnedWorkerId?: number;
  /**
   * The clock the lease is timed with, in ms. Monotonic by default (`performance.now`): a wall clock stepped
   * back by NTP would stretch the local expiry past Valkey's, which counts down on its own timer.
   */
  readonly now?: () => number;
}

interface WorkerLease {
  readonly workerId: number;
  readonly generator: SnowflakeGenerator;
  expiresAt: number;
}

/**
 * The ADR 0003 generator: a worker id leased from Valkey, renewed in the background. A process without a live
 * lease refuses to make ids rather than risk a duplicate. Boot does not depend on Valkey: an unreachable Valkey
 * is logged and retried, so `/readyz` can report it instead of the process failing to start.
 */
export class ValkeySnowflakeGenerator implements IdGeneratorPort, OnApplicationBootstrap, OnApplicationShutdown {
  private readonly instance = randomUUID();
  private readonly firstWorkerId: number;
  private readonly lastWorkerId: number;
  private readonly now: () => number;
  private lease: WorkerLease | undefined;
  private renewal: NodeJS.Timeout | undefined;
  private acquiring: Promise<void> | undefined;

  constructor(
    private readonly redis: Redis,
    private readonly options: WorkerIdOptions = {},
    private readonly signals: Pick<TenancySignalsPort, 'leaseEvent'> = new OtelTenancySignals(),
  ) {
    this.firstWorkerId = options.firstWorkerId ?? 0;
    this.lastWorkerId = options.lastWorkerId ?? LEASED_WORKER_ID_MAX;
    this.now = options.now ?? monotonicNow;
  }

  /** The worker id in use, or `undefined` without a lease. */
  get workerId(): number | undefined {
    return this.lease?.workerId;
  }

  /**
   * @throws {IdGeneratorNotReadyError} without a live lease.
   * @throws {ClockMovedBackwardsError} when the clock jumped back too far; the lease is given up and re-taken.
   */
  next(): Snowflake {
    const lease = this.lease;
    if (lease === undefined || this.now() >= lease.expiresAt) {
      throw new IdGeneratorNotReadyError();
    }
    try {
      return lease.generator.next();
    } catch (error) {
      if (error instanceof ClockMovedBackwardsError) {
        this.relinquish();
      }
      throw error;
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.options.pinnedWorkerId !== undefined) {
      this.lease = this.leaseOn(this.options.pinnedWorkerId, Number.POSITIVE_INFINITY);
      return;
    }
    await this.acquireLogged();
    this.renewal = setInterval(() => void this.renew(), WORKER_LEASE_RENEW_MS);
    this.renewal.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.renewal);
    const lease = this.lease;
    this.lease = undefined;
    if (lease !== undefined && this.options.pinnedWorkerId === undefined) {
      await this.release(lease);
    }
    this.redis.disconnect();
  }

  /** One renewal step; public so tests need not wait for the timer. */
  async renew(): Promise<void> {
    const lease = this.lease;
    if (lease === undefined) {
      await this.acquireLogged();
      return;
    }
    // Taken before the call: the TTL runs in Valkey from when it receives the command, so a slow reply must not
    // stretch the local expiry past the real one (TEN-7).
    const sentAt = this.now();
    try {
      const mayUseUntil = Math.max(Date.now(), lease.generator.usedUntilMs) + WORKER_LEASE_TTL_MS;
      const renewed = await this.runOnWorker(RENEW_IF_OWNED, lease.workerId, WORKER_LEASE_TTL_MS, mayUseUntil);
      if (renewed === TAKEN) {
        lease.expiresAt = sentAt + WORKER_LEASE_TTL_MS;
        this.signals.leaseEvent('renewed');
        return;
      }
      // A clock step may have replaced the lease while this renewal was in flight; that new lease is not lost.
      if (this.lease !== lease) return;
      Logger.warn(JSON.stringify({ event: 'tenancy.snowflake.lease_lost', workerId: lease.workerId }), LOG_CONTEXT);
      this.signals.leaseEvent('lost');
      this.lease = undefined;
      await this.acquireLogged();
    } catch (error) {
      // The lease stays usable until it expires: next() checks expiresAt, and Valkey may be back by then.
      this.signals.leaseEvent('failed');
      Logger.error(faultLine('tenancy.snowflake.renew_failed', error), LOG_CONTEXT);
    }
  }

  private relinquish(): void {
    const lease = this.lease;
    this.lease = undefined;
    if (lease !== undefined && this.options.pinnedWorkerId === undefined) {
      void this.release(lease).then(() => this.acquireLogged());
    }
  }

  private async release({ workerId, generator }: WorkerLease): Promise<void> {
    try {
      await this.runOnWorker(RELEASE_IF_OWNED, workerId, generator.usedUntilMs);
    } catch (error) {
      Logger.warn(faultLine('tenancy.snowflake.release_failed', error, { workerId }), LOG_CONTEXT);
    }
  }

  private runOnWorker(script: string, workerId: number, ...values: readonly number[]): Promise<unknown> {
    const keys = [workerLeaseKey(workerId), workerUsedUntilKey(workerId)];
    return this.redis.eval(script, KEYS_PER_WORKER, ...keys, this.instance, ...values);
  }

  private acquireLogged(): Promise<void> {
    this.acquiring ??= this.acquireOnce().finally(() => {
      this.acquiring = undefined;
    });
    return this.acquiring;
  }

  private async acquireOnce(): Promise<void> {
    if (this.lease !== undefined) return;
    try {
      this.lease = await this.acquire();
      this.signals.leaseEvent('leased');
      Logger.info(`Leased snowflake worker id ${String(this.lease.workerId)}`, LOG_CONTEXT);
    } catch (error) {
      this.signals.leaseEvent('failed');
      Logger.error(faultLine('tenancy.snowflake.lease_failed', error), LOG_CONTEXT);
    }
  }

  private async acquire(): Promise<WorkerLease> {
    for (let workerId = this.firstWorkerId; workerId <= this.lastWorkerId; workerId += 1) {
      const sentAt = this.now();
      const startsAt = Date.now();
      const taken = await this.runOnWorker(
        ACQUIRE_IF_FREE_AND_UNUSED,
        workerId,
        WORKER_LEASE_TTL_MS,
        startsAt,
        startsAt + WORKER_LEASE_TTL_MS,
      );
      if (taken === TAKEN) {
        return this.leaseOn(workerId, sentAt + WORKER_LEASE_TTL_MS, startsAt);
      }
    }
    throw new NoWorkerIdAvailableError();
  }

  private leaseOn(workerId: number, expiresAt: number, startsAt?: number): WorkerLease {
    return { workerId, generator: new SnowflakeGenerator(workerId, Date.now, startsAt), expiresAt };
  }
}
