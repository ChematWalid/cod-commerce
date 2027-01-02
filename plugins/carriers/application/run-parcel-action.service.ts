import { PARCEL_ACTION_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import {
  ACCOUNT_CHANGED_DELAY_SECONDS,
  DISPATCH_RETRY_HOLD_MS,
  MAX_CARRIER_CALLS,
  MS_PER_SECOND,
} from '../domain/constants';
import type { ParcelActionEnd, ParcelActionRecord } from '../domain/parcel-action';
import { parcelRefOf } from '../domain/parcel-ref';
import type { OrderParcels } from '../domain/ports/dispatch-job.port';
import type { ParcelActionJob, ParcelActionQueuePort, ParcelActionSignals } from '../domain/ports/parcel-action.port';
import { waitOf } from '../domain/retry-after';
import type { CarrierCallFailure, CarrierCalls } from './carrier-calls';
import { PARCEL_ACTION_ASKS } from './parcel-action-asks';
import type { ParcelActionHandlers } from './parcel-action-handlers';
import { ActionsNotHeldError, type HeldActions, type ParcelActionHolds } from './parcel-action-hold';

/** What {@link RunParcelActionService} works with. */
export interface RunParcelActionPorts {
  readonly holds: ParcelActionHolds;
  readonly handlers: ParcelActionHandlers;
  readonly calls: Pick<CarrierCalls, 'call'>;
  readonly parcels: Pick<OrderParcels, 'byIds'>;
  readonly queue: ParcelActionQueuePort;
  readonly signals: ParcelActionSignals;
  readonly now: () => Date;
  /** From 0 to 1; spreads the jobs a rate limit put off, so they do not come back together. */
  readonly random: () => number;
}

/** Fails the queue's attempt so it runs the job again; ids and a code only, since the queue logs it. */
export class ParcelActionAgainError extends Error {
  override readonly name = 'ParcelActionAgainError';

  constructor(groupId: string, why: string) {
    super(`Parcel actions ${groupId} are asked for again: ${why}`);
  }
}

type FailureKind = CarrierCallFailure['kind'];

/** The code of actions that end on a failed call. */
const CODE_OF: Readonly<Record<Exclude<FailureKind, 'bucket_empty' | 'account_changed'>, string>> = {
  auth: C.AUTH_FAILED,
  credentials_unreadable: C.AUTH_FAILED,
  breaker_open: C.UNAVAILABLE,
  account_missing: C.ACCOUNT_NOT_FOUND,
  business_suspended: C.BUSINESS_SUSPENDED,
  rate_limited: C.RATE_LIMITED,
  unavailable: C.NO_ANSWER,
  no_answer: C.NO_ANSWER,
};

const errorNameOf = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

/**
 * The job of one cancel, or of a batch's parcels at one account (ADR 0013, D5214). It asks the carrier once and keeps
 * the answer before it applies any of it, each parcel in a transaction of its own; a run that dies anywhere leaves rows
 * the next one goes on from. Asking twice is safe: a cancel is idempotent, and the rest change nothing twice.
 */
export class RunParcelActionService {
  constructor(private readonly ports: RunParcelActionPorts) {}

  /**
   * One run of `job` in its business's `scope`. It ends quietly when another run holds the actions or they are over,
   * ends those whose runs are used up, and throws to be run again by the queue. True only when it ended used-up ones.
   */
  async run(scope: TenantScope, job: ParcelActionJob): Promise<boolean> {
    const claim = await this.ports.holds.claim(scope, job.groupId);
    if (claim === null) return false;
    if (claim.kind === 'exhausted') {
      this.report(scope, claim.actions, claim.end);
      return true;
    }
    await this.runClaimed(scope, job, claim);
    return false;
  }

  private async runClaimed(scope: TenantScope, job: ParcelActionJob, claim: HeldActions): Promise<void> {
    let held: HeldActions = claim;
    try {
      const answered = isAnswered(claim) ? claim : await this.ask(scope, job, claim);
      if (answered === null) return;
      held = answered;
      await this.settle(scope, held);
    } catch (error: unknown) {
      if (error instanceof ActionsNotHeldError) return;
      await this.letGo(scope, job, held, error);
      throw error;
    }
  }

  /** The actions with the carrier's answers saved, or null when they ended or wait without one. */
  private async ask(scope: TenantScope, job: ParcelActionJob, held: HeldActions): Promise<HeldActions | null> {
    const actions = await this.stillEligible(scope, held);
    const parcels = await this.ports.parcels.byIds(
      scope,
      actions.map(({ parcelId }) => parcelId),
    );
    const [first, ...others] = parcels;
    if (first === undefined) return null;
    const [{ carrierAccountId }] = actions as readonly [ParcelActionRecord];
    const result = await this.ports.calls.call(scope, carrierAccountId, (adapter, account, call) =>
      PARCEL_ACTION_ASKS[job.kind](
        adapter,
        account,
        [parcelRefOf(first, account), ...others.map((parcel) => parcelRefOf(parcel, account))],
        call,
      ),
    );
    if (!result.ok) return this.notAnswered(scope, job, { ...held, actions }, result.failure);
    const numbers = new Map(parcels.map(({ id, trackingNumber }) => [id, trackingNumber]));
    const answered = actions.map((action) => ({
      ...action,
      carrierOutcome: result.value(numbers.get(action.parcelId) ?? ''),
    }));
    return this.ports.holds.keepOutcomes(scope, held, answered);
  }

  /** Ends the actions whose parcel moved on since they were asked, and answers the others. */
  private async stillEligible(scope: TenantScope, held: HeldActions): Promise<readonly ParcelActionRecord[]> {
    const eligible: ParcelActionRecord[] = [];
    for (const action of held.actions) {
      // An earlier run may have had the cancel accepted and lost the answer: only asking again can tell (D5215).
      const mayBeCancelled = action.kind === 'undispatch' && held.attempts > 1;
      const end = mayBeCancelled ? null : await this.ports.handlers.of(action.kind).check(scope, action.parcelId);
      if (end === null) {
        eligible.push(action);
        continue;
      }
      await this.ports.holds.end(scope, held, end, action.id);
      this.report(scope, [action], end);
    }
    return eligible;
  }

  /** @throws {ParcelActionAgainError} while the carrier may still answer the next run. */
  private async notAnswered(
    scope: TenantScope,
    job: ParcelActionJob,
    held: HeldActions,
    failure: CarrierCallFailure,
  ): Promise<null> {
    const { kind } = failure;
    const { attempts } = held;
    // The carrier was not asked, so the run does not count.
    const uncounted = { why: kind, attempts: attempts - 1 };
    if (kind === 'bucket_empty') {
      return this.putOff(scope, job, held, { ...uncounted, seconds: failure.retryAfterSeconds });
    }
    if (kind === 'account_changed') {
      return this.putOff(scope, job, held, { ...uncounted, seconds: ACCOUNT_CHANGED_DELAY_SECONDS });
    }
    if (attempts < MAX_CARRIER_CALLS) {
      if (kind === 'rate_limited') {
        return this.putOff(scope, job, held, { why: kind, attempts, seconds: waitOf(failure.retryAfterSeconds) });
      }
      if (kind === 'unavailable' || kind === 'no_answer') throw new ParcelActionAgainError(held.groupId, kind);
    }
    const end = { status: 'failed', code: CODE_OF[kind] } as const;
    await this.ports.holds.end(scope, held, end);
    this.report(scope, held.actions, end);
    return null;
  }

  private async putOff(
    scope: TenantScope,
    job: ParcelActionJob,
    held: HeldActions,
    { why, seconds, attempts }: { readonly why: string; readonly seconds: number; readonly attempts: number },
  ): Promise<null> {
    const delayMs = Math.ceil(seconds * MS_PER_SECOND * (1 + this.ports.random()));
    // Saved before the job is added, or the reconciler would take the waiting actions for lost ones (B2).
    const nextAttemptAt = new Date(this.ports.now().getTime() + delayMs);
    if (!(await this.ports.holds.release(scope, held, { nextAttemptAt, attempts }))) return null;
    await this.ports.queue.later(job, delayMs);
    this.ports.signals.actionsPutOff({ ...job, why });
    return null;
  }

  /** Applies every answer, one failing or not; on the last run the ones that still fail end so. */
  private async settle(scope: TenantScope, held: HeldActions): Promise<void> {
    const failures: unknown[] = [];
    for (const action of held.actions) {
      try {
        this.report(scope, [action], await this.settleOne(scope, held, action));
      } catch (error: unknown) {
        if (error instanceof ActionsNotHeldError) throw error;
        failures.push(error);
        if (held.attempts < MAX_CARRIER_CALLS) continue;
        const end = { status: 'failed', code: C.SETTLE_FAILED } as const;
        await this.ports.holds.end(scope, held, end, action.id);
        this.report(scope, [action], end, errorNameOf(error));
      }
    }
    if (failures.length > 0 && held.attempts < MAX_CARRIER_CALLS) throw failures[0];
  }

  private settleOne(
    scope: TenantScope,
    held: HeldActions,
    { id, kind, parcelId, carrierOutcome, requestedById, createdAt }: ParcelActionRecord,
  ): Promise<ParcelActionEnd> {
    return this.ports.holds.settle(scope, held, id, (tx) =>
      // Saved for this very kind by `ask`.
      this.ports.handlers.of(kind).settle(tx, { parcelId, outcome: carrierOutcome as never, requestedById, createdAt }),
    );
  }

  /** A failed run must not keep its lease, or the queue's next one would find the actions held and strand them (B2). */
  private async letGo(scope: TenantScope, job: ParcelActionJob, held: HeldActions, error: unknown): Promise<void> {
    const nextAttemptAt = new Date(this.ports.now().getTime() + DISPATCH_RETRY_HOLD_MS);
    try {
      if (!(await this.ports.holds.release(scope, held, { nextAttemptAt, attempts: held.attempts }))) return;
      this.ports.signals.actionsPutOff({ ...job, why: errorNameOf(error) });
    } catch {
      // The database is away: the lease runs out by itself and the reconciler goes on; the first error is the one to throw.
      this.ports.signals.actionsPutOff({ ...job, why: 'lease_kept' });
    }
  }

  private report(
    { businessId }: TenantScope,
    actions: readonly ParcelActionRecord[],
    end: ParcelActionEnd,
    error?: string,
  ): void {
    for (const { id, parcelId, kind, carrierAccountId } of actions) {
      this.ports.signals.actionEnded({ id, parcelId, kind, carrierAccountId, businessId, ...end, error });
    }
  }
}

/** The answers were saved together, so the first speaks for all. */
const isAnswered = ({ actions: [first] }: HeldActions): boolean => first !== undefined && first.carrierOutcome !== null;
