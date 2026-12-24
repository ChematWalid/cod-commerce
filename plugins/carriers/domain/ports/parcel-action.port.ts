import type { ParcelActionKind, TenantScope } from '@cod/shared';
import type { NewParcelAction, ParcelActionEnd, ParcelActionPatch, ParcelActionRecord } from '../parcel-action';

/** The open actions of one job, as the run that took them until `lease` names them; null: nobody holds them. */
export interface ActionHold {
  readonly groupId: string;
  readonly lease: Date | null;
}

/** The business's parcel actions; another business's are not found. */
export interface ParcelActionStore {
  newId(): string;
  /** Opens actions, leaving out a parcel that has one open already. */
  insertAbsent(scope: TenantScope, actions: readonly NewParcelAction[]): Promise<void>;
  ofBatch(scope: TenantScope, batchId: string): Promise<readonly ParcelActionRecord[]>;
  openOf(scope: TenantScope, parcelIds: readonly string[]): Promise<readonly ParcelActionRecord[]>;
  /** The open actions of a job, locked until the scope's transaction ends. */
  lockOpen(scope: TenantScope, groupId: string): Promise<readonly ParcelActionRecord[]>;
  /** Changes the open actions under `hold`, or the one named; answers how many it still held. */
  updateHeld(scope: TenantScope, hold: ActionHold, patch: ParcelActionPatch, id?: string): Promise<number>;
}

/** The actions that are over, of every business. */
export interface SettledParcelActions {
  /** Deletes up to `limit` that ended before `before`; answers how many. */
  deleteSettledBefore(before: Date, limit: number): Promise<number>;
}

/** The queue payload of one job's actions: ids only, and a hint; the rows say what is left to do. */
export interface ParcelActionJob {
  readonly jobId: string;
  readonly businessId: string;
  /** Tells the job from a dispatch, on the queue they share. */
  readonly kind: ParcelActionKind;
  readonly groupId: string;
}

export interface ParcelActionQueuePort {
  /** Hands the rest of `job`'s work to a new job that starts in `delayMs`; the caller then ends this one. */
  later(job: ParcelActionJob, delayMs: number): Promise<void>;
}

/** Queues the jobs of new actions once the scope's transaction has committed, and never when it did not. */
export interface ParcelActionAnnouncer {
  opened(scope: TenantScope, jobs: readonly ParcelActionJob[]): Promise<void>;
}

/** Which action a signal is about: ids and codes only. */
export type ParcelActionSignal = Pick<ParcelActionRecord, 'id' | 'parcelId' | 'kind' | 'carrierAccountId'> & {
  readonly businessId: string;
};

/** Where a job reports what became of its actions, after it is committed; no call may throw. */
export interface ParcelActionSignals {
  /** `error` is the class name of what kept the answer from being applied. */
  actionEnded(action: ParcelActionSignal & ParcelActionEnd & { readonly error?: string | undefined }): void;
  /** The run ended and another follows; `why` is a call failure's kind, or an error's class name. */
  actionsPutOff(job: Pick<ParcelActionJob, 'groupId' | 'businessId' | 'kind'> & { readonly why: string }): void;
  /** The actions are saved but their jobs are not queued: the reconciler queues them. */
  actionsNotQueued(lost: { readonly businessId: string; readonly count: number; readonly error: string }): void;
}
