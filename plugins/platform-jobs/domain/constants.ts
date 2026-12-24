import type { QueuePool } from '@cod/shared';

/** Separates the pool from the BullMQ id in a job id that leaves the pooled strategy: `critical.ob-7301`. */
export const POOLED_JOB_ID_SEPARATOR = '.';

/** BullMQ's default key root; a pool's prefix is `bull:{APP_ENV}:{pool}` (D100). */
export const BULL_PREFIX_ROOT = 'bull';

/** Id of the stock task that cleans the job list index; the pooled task keeps it so it replaces the stock one. */
export const CLEAN_JOB_QUEUE_INDEX_TASK_ID = 'clean-job-queue-index';

const SECONDS_PER_HOUR = 3600;
const HOURS_PER_DAY = 24;
const FAILED_JOB_KEEP_DAYS = 14;

/** Completed jobs stay one hour, at most 1 000 of them (ADR 0013 (e), D101). */
export const KEEP_COMPLETED_JOBS = { age: SECONDS_PER_HOUR, count: 1000 } as const;

/** Failed jobs stay 14 days, for inspection and the reconciler (ADR 0013 (e), D101). */
export const KEEP_FAILED_JOBS = { age: FAILED_JOB_KEEP_DAYS * HOURS_PER_DAY * SECONDS_PER_HOUR } as const;

/** A semaphore lease lasts 10 min; a holder whose process died stops counting after it (D103). */
export const SEMAPHORE_LEASE_MS = 600_000;
/** The shortest wait before a job turned away by a busy semaphore runs again (D103). */
export const SEMAPHORE_RETRY_MIN_MS = 5_000;
/** The longest such wait; the spread keeps re-queued jobs of one business from returning together (D103). */
export const SEMAPHORE_RETRY_MAX_MS = 30_000;

/** Failures within {@link BREAKER_WINDOW_MS} that open a breaker (D103). */
export const BREAKER_FAILURE_THRESHOLD = 5;
/** The sliding window in which failures are counted (D103). */
export const BREAKER_WINDOW_MS = 120_000;
/** How long an open breaker turns calls away before it lets one probe through (D103). */
export const BREAKER_OPEN_MS = 60_000;
/** A probe that has not reported within this long is presumed lost, and the next caller probes instead. */
export const BREAKER_PROBE_LEASE_MS = 60_000;
/** An open breaker's record is dropped after a day without traffic, which closes it. */
export const BREAKER_RECORD_TTL_MS = 86_400_000;

/** How long a Valkey command of the semaphore or the breaker may take before it is given up (D31, D103). */
export const VALKEY_COMMAND_TIMEOUT_MS = 250;
/** After a Valkey failure it is not asked again for this long, so an outage does not add a timeout to every job. */
export const VALKEY_OUTAGE_RETRY_MS = 2_000;
/** The most often the same Valkey outage is logged. */
export const VALKEY_ERROR_LOG_INTERVAL_MS = 30_000;
/** Command timeouts in a row after which the Valkey socket is presumed hung and replaced. */
export const VALKEY_HUNG_SOCKET_TIMEOUTS = 5;
/** How long boot waits for the first Valkey connection before carrying on without one. */
export const VALKEY_STARTUP_WAIT_MS = 1_000;

/** A continuation job id ends in `-r{n}`: the n-th re-queue of a job a busy semaphore turned away (D103). */
export const CONTINUATION_SUFFIX = /^(?<base>.+)-r(?<count>\d+)$/;

/** The longest scheduled task id the heartbeat table stores. */
export const TASK_ID_MAX_LENGTH = 100;

/** How much a continuation's count grows over the job it continues. */
export const CONTINUATION_STEP = 1;

/** Rows the reconciler takes from a source in one batch (D105). */
export const RECONCILE_BATCH_SIZE = 500;
/** How long one reconciler run keeps taking batches (D105). */
export const RECONCILE_BUDGET_MS = 40_000;
/** The meter the platform's metrics live on, and the reconciler's counters by queue (ADR 0015, S3). */
export const JOBS_METER_NAME = 'cod-platform';
export const RECONCILER_REQUEUED_METRIC = 'job_reconciler_requeued_total';
export const RECONCILER_EXHAUSTED_METRIC = 'job_reconciler_exhausted_total';

/** The reconciler's scheduled task. */
export const JOB_RECONCILER_TASK_ID = 'job-reconciler';

const FIVE_MINUTES_MS = 300_000;
const THIRTY_MINUTES_MS = 1_800_000;

/** How long a live job may sit without finishing before the reconciler replaces it, by pool (D105). */
export const RECONCILE_SLA_MS = {
  critical: FIVE_MINUTES_MS,
  dispatch: FIVE_MINUTES_MS,
  bulk: THIRTY_MINUTES_MS,
  documents: THIRTY_MINUTES_MS,
} as const satisfies Record<QueuePool, number>;

/** The run metrics of every platform queue (issue 556), labelled by queue name (and result). */
export const JOB_METRICS = {
  runs: 'jobs_runs_total',
  duration: 'job_run_duration_seconds',
  wait: 'job_wait_seconds',
} as const;
export const JOB_RESULTS = ['ok', 'retry', 'exhausted'] as const;
export const JOB_DURATION_BUCKETS_SECONDS = [0.01, 0.05, 0.1, 0.5, 1, 5, 15, 60, 300, 900] as const;

/** Scheduled task, breaker and semaphore signals (issue 556). `breaker` is a provider name, never an account. */
export const TASK_METRICS = { runs: 'scheduler_task_runs_total', duration: 'scheduler_task_duration_seconds' } as const;
export const TASK_RESULTS = ['ok', 'failed'] as const;
export const BREAKER_CHANGES_METRIC = 'breaker_state_changes_total';
export const SEMAPHORE_DENIALS_METRIC = 'business_semaphore_denials_total';
/** The least time between two saturation log lines of one queue. */
export const SEMAPHORE_LOG_INTERVAL_MS = 60_000;
