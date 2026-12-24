import type { JobTable } from '../../domain/job-kinds';

export const JOB_OUTCOMES = ['done', 'failed', 'refused', 'dropped'] as const;
/** What a run can count rows as, per kind. */
export const ROW_RESULTS = {
  import: ['created', 'updated', 'failed'],
  export: ['exported', 'skipped'],
} as const satisfies Record<JobTable, readonly string[]>;

/** How a job's run ended; a run that did nothing (its row gone or over) reports nothing. */
export interface JobReport {
  readonly outcome: 'done' | 'failed' | 'refused';
  readonly errorCode?: string;
  readonly rows?: Readonly<Record<string, number>>;
}

/** A job as the signals name it: never its business, store or rows. */
export interface SignalledJob {
  readonly jobId: string;
  readonly kind: string;
}

/**
 * The signals of the `imports-exports` jobs (issue 551). Only the kinds catalog-import stores are counted and timed;
 * another plugin's kind is only logged. No method throws for a failed recorder.
 */
export interface ImportSignalsPort {
  ended(job: SignalledJob, report: JobReport): void;
  dropped(job: SignalledJob, reason: string): void;
  run<T>(kind: string, work: () => Promise<T>): Promise<T>;
}
