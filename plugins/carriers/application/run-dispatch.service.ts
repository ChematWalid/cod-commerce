import type { DispatchReason, TenantScope } from '@cod/shared';
import { DISPATCH_RETRY_HOLD_MS, PUT_OFF_MARGIN_MS } from '../domain/constants';
import type { ParcelRecord } from '../domain/parcel';
import type { CarrierAccountStore } from '../domain/ports/account-store.port';
import type {
  DispatchJob,
  DispatchQueuePort,
  DispatchSignal,
  DispatchSignals,
  ParcelStore,
} from '../domain/ports/dispatch-job.port';
import { isTransientError } from '../domain/transient-error';
import type { CarrierHandover } from './carrier-handover';
import { CREATE_GRACE, type Handover } from './handover-ends';
import type { FailedParcel, ParcelClaim, ParcelFailure, ParcelSettlement } from './parcel-settlement';

/** What {@link RunDispatchService} works with. */
export interface RunDispatchPorts {
  readonly settlement: ParcelSettlement;
  readonly handover: CarrierHandover;
  readonly accounts: Pick<CarrierAccountStore, 'find'>;
  readonly parcels: Pick<ParcelStore, 'updateHeld'>;
  readonly queue: Pick<DispatchQueuePort, 'later'>;
  readonly signals: DispatchSignals;
  readonly now: () => Date;
  /** From 0 to 1; spreads the jobs a rate limit or an outage put off, so they do not come back together. */
  readonly random: () => number;
}

/** Fails the queue's attempt so it runs the parcel again; ids and a code only, since the queue logs it. */
export class DispatchAgainError extends Error {
  override readonly name = 'DispatchAgainError';

  constructor(parcelId: string, why: string) {
    super(`Parcel ${parcelId} is asked for again: ${why}`);
  }
}

export class QueueAwayError extends Error {
  override readonly name = 'QueueAwayError';

  constructor(parcelId: string, cause: unknown) {
    super(`The queue did not take the next job of parcel ${parcelId}`, { cause });
  }
}

const saysNothingOfTheParcel = (error: unknown): boolean =>
  error instanceof DispatchAgainError || error instanceof QueueAwayError || isTransientError(error);

interface RunningAttempt {
  readonly job: DispatchJob;
  readonly claim: ParcelClaim;
  readonly signal: DispatchSignal;
}

type PutOff = Extract<Handover, { kind: 'later' }>;

const SECOND_MS = 1_000;
/**
 * How many tries a put-off that never reached the carrier uses up; the handover counted the others itself. An empty
 * bucket gives its call back; an open breaker let no call start, yet a parcel does not wait for it for ever (D5712).
 */
const UNCOUNTED_TRIES: ReadonlyMap<string, number> = new Map([
  ['bucket_empty', 0],
  ['breaker_open', 1],
]);
const REASON_AFTER_WAITING: ReadonlyMap<string, DispatchReason> = new Map([
  ['bucket_empty', 'carrierRateLimited'],
  ['rate_limited', 'carrierRateLimited'],
  ['breaker_open', 'carrierUnavailable'],
  ['not_reached', 'carrierUnavailable'],
]);
/** A parcel whose account's system cannot be read any more. */
const UNKNOWN_SYSTEM = 'unknown';

/**
 * The job of one parcel (ADR 0013, B1, B2). Each step commits on its own, so a run that dies anywhere leaves a row the
 * next one can go on from: claimed, call marked, number saved, shipped.
 */
export class RunDispatchService {
  constructor(private readonly ports: RunDispatchPorts) {}

  /**
   * Runs one attempt of `job` in its business's `scope`. It ends quietly when another job holds the parcel or it is
   * over, and throws to be run again by the queue.
   */
  run(scope: TenantScope, job: DispatchJob): Promise<void> {
    return this.ports.signals.parcel(() =>
      this.runParcel(scope, job).catch(async (error: unknown) => {
        if (!saysNothingOfTheParcel(error)) await this.giveUp(scope, job.parcelId);
        throw error;
      }),
    );
  }

  /** A failed attempt may be one too many; a failure to give up is told, and the attempt's own error is thrown. */
  private async giveUp(scope: TenantScope, parcelId: string): Promise<void> {
    try {
      const failed = await this.ports.settlement.endAfterError(scope, parcelId);
      if (failed !== null) await this.reportFailed(scope, failed);
    } catch (error: unknown) {
      const why = error instanceof Error ? error.name : 'unknown';
      this.ports.signals.giveUpFailed({ businessId: scope.businessId, parcelId, error: why });
    }
  }

  private async runParcel(scope: TenantScope, job: DispatchJob): Promise<void> {
    const claiming = await this.ports.settlement.claim(scope, job.parcelId);
    if (claiming === null) return;
    if (claiming.kind === 'refused') return this.reportFailed(scope, claiming);
    const { claim } = claiming;
    try {
      await this.attempt(scope, job, claim);
    } catch (error: unknown) {
      await this.letGo(scope, claim, error);
      throw error;
    }
  }

  /** Ends a parcel that used all its calls and whose last job never came back (the reconciler's `markExhausted`). */
  async exhaust(scope: TenantScope, parcelId: string): Promise<boolean> {
    const failed = await this.ports.settlement.fail(scope, parcelId, null, ({ callStartedAt }) => ({
      reason: 'carrierUnavailable',
      detail: null,
      callStartedAt,
    }));
    if (failed !== null) await this.reportFailed(scope, failed);
    return failed !== null;
  }

  async endOverdue(scope: TenantScope, parcelId: string): Promise<boolean> {
    const failed = await this.ports.settlement.endOverdue(scope, parcelId);
    if (failed !== null) await this.reportFailed(scope, failed);
    return failed !== null;
  }

  private async attempt(scope: TenantScope, job: DispatchJob, claim: ParcelClaim): Promise<void> {
    const { parcel } = claim;
    const account = await this.ports.accounts.find(scope, parcel.carrierAccountId);
    const signal = signalOf(scope, parcel, account?.system);
    this.ports.signals.started(signal);
    if (parcel.trackingNumber === null) {
      const handover = await this.ports.handover.run(scope, claim, account);
      if (handover.kind !== 'accepted') return this.settle(scope, { job, claim, signal }, handover);
    }
    const shipped = await this.ports.settlement.ship(scope, parcel.id);
    if (shipped !== null) this.ports.signals.succeeded({ ...signal, ...shipped });
  }

  private async settle(
    scope: TenantScope,
    running: RunningAttempt,
    handover: Exclude<Handover, { kind: 'accepted' }>,
  ): Promise<void> {
    const { parcel, lease } = running.claim;
    if (handover.kind === 'again') throw new DispatchAgainError(parcel.id, handover.why);
    const failed =
      handover.kind === 'failed'
        ? await this.ports.settlement.fail(scope, parcel.id, lease, () => handover)
        : await this.ports.settlement.endInsteadOfPutOff(scope, running.claim, failureAfterWaiting(handover));
    if (failed !== null) this.ports.signals.failed({ ...running.signal, reason: failed.reason });
    else if (handover.kind === 'later') await this.putOff(scope, running, handover);
  }

  private async putOff(
    scope: TenantScope,
    { job, claim: { parcel, lease }, signal }: RunningAttempt,
    { why, delaySeconds, callStartedAt }: PutOff,
  ): Promise<void> {
    const spread = why === CREATE_GRACE ? 1 : 1 + this.ports.random();
    const delayMs = Math.ceil(delaySeconds * SECOND_MS * spread);
    // Saved before the job is added, or the reconciler would take the waiting parcel for a lost one (B2).
    const nextAttemptAt = new Date(this.ports.now().getTime() + delayMs);
    const uncounted = UNCOUNTED_TRIES.get(why);
    const attempts = uncounted === undefined ? {} : { attempts: parcel.attempts + uncounted };
    // Held until then, so a job that came late or a second one ends quietly instead of spending a call (issue 623).
    const claimedUntil = new Date(nextAttemptAt.getTime() - PUT_OFF_MARGIN_MS);
    const waiting = { claimedUntil, nextAttemptAt, callStartedAt, ...attempts };
    if (!(await this.ports.parcels.updateHeld(scope, parcel.id, lease, waiting))) return;
    try {
      await this.ports.queue.later(job, delayMs);
    } catch (error: unknown) {
      // No job is coming for it, so the queue's retry of this one must find it free.
      await this.letGo(scope, { parcel, lease: claimedUntil }, error);
      throw new QueueAwayError(parcel.id, error);
    }
    this.ports.signals.putOff({ ...signal, why });
  }

  /**
   * An attempt that failed must not keep its lease, or the queue's next one would find the parcel held and strand it
   * (B2). The call's mark stays, so that one asks the carrier before it makes anything.
   */
  private async letGo(scope: TenantScope, { parcel, lease }: ParcelClaim, error: unknown): Promise<void> {
    const nextAttemptAt = new Date(this.ports.now().getTime() + DISPATCH_RETRY_HOLD_MS);
    const why = error instanceof Error ? error.name : 'unknown';
    try {
      const waiting = { claimedUntil: null, nextAttemptAt };
      if (!(await this.ports.parcels.updateHeld(scope, parcel.id, lease, waiting))) return;
      this.ports.signals.putOff({ ...signalOf(scope, parcel), why });
    } catch {
      // The database is away: the lease runs out by itself and the reconciler goes on; the first error is the one to throw.
      this.ports.signals.putOff({ ...signalOf(scope, parcel), why: 'lease_kept' });
    }
  }

  private async reportFailed(scope: TenantScope, { parcel, reason }: FailedParcel): Promise<void> {
    try {
      const account = await this.ports.accounts.find(scope, parcel.carrierAccountId);
      this.ports.signals.failed({ ...signalOf(scope, parcel, account?.system), reason });
    } catch (error: unknown) {
      const accountError = error instanceof Error ? error.name : 'unknown';
      this.ports.signals.failed({ ...signalOf(scope, parcel), reason, accountError });
    }
  }
}

const failureAfterWaiting = ({ why, callStartedAt }: PutOff): ParcelFailure => ({
  reason: REASON_AFTER_WAITING.get(why) ?? 'dispatchFailed',
  detail: null,
  callStartedAt,
});

const signalOf = (
  { businessId }: TenantScope,
  { id, carrierAccountId, createdAt }: ParcelRecord,
  system: string = UNKNOWN_SYSTEM,
): DispatchSignal => ({ parcelId: id, businessId, carrierAccountId, system, askedAt: createdAt });
