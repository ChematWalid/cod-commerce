import type { BusinessId } from '@cod/shared';

/** A label job that is over: its file, if it made one, is what expires. */
export interface FinishedLabelJob {
  readonly id: string;
  readonly businessId: BusinessId;
  readonly updatedAt: Date;
}

export interface FinishedLabelJobs {
  /** Those of every business that ended before `before`, oldest first, from `after` on. */
  finishedBefore(query: {
    readonly before: Date;
    readonly limit: number;
    readonly after?: FinishedLabelJob | undefined;
  }): Promise<readonly FinishedLabelJob[]>;
  /** Deletes the file, then the job, so a failure in between is tried again by the next run. */
  forget(job: FinishedLabelJob): Promise<void>;
}

/** Where the expiry reports; ids and class names only. */
export interface LabelExpirySignals {
  labelsExpired(count: number): void;
  labelExpiryFailed(ref: { readonly businessId: string; readonly jobId: string }, error: unknown): void;
}
