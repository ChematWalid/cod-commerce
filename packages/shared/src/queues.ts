import { DomainError } from './errors/domain-error';

/**
 * Worker pools of ADR 0013: critical queues are kept apart from bulk and LLM work. A pool is one BullMQ queue whose
 * workers take any of its jobs, so a queue whose jobs wait minutes for someone else has a pool of its own (D5527).
 */
export const QUEUE_POOLS = ['critical', 'dispatch', 'bulk', 'documents'] as const;
export type QueuePool = (typeof QUEUE_POOLS)[number];

/** `WORKER_POOL` values; `all` runs every queue in one process (the Launch layout). */
export const WORKER_POOLS = ['critical', 'bulk', 'all'] as const;
export type WorkerPool = (typeof WORKER_POOLS)[number];

/** The queue pools a worker runs. */
const POOLS_OF: Readonly<Record<WorkerPool, readonly QueuePool[]>> = {
  critical: ['critical', 'dispatch'],
  bulk: ['bulk', 'documents'],
  all: QUEUE_POOLS,
};

/** Retry and fairness settings of one queue. "Attempts" is the total number of tries (ADR 0013 "retries"). */
export interface QueueSpec {
  readonly pool: QueuePool;
  readonly concurrency: number;
  readonly attempts: number;
  readonly backoff: { readonly type: 'exponential' | 'fixed'; readonly delayMs: number };
}

const exponential = (pool: QueuePool, concurrency: number, attempts: number, delayMs: number): QueueSpec => ({
  pool,
  concurrency,
  attempts,
  backoff: { type: 'exponential', delayMs },
});

// Stock Vendure queues run once; their own code decides about retrying.
const STOCK: QueueSpec = {
  pool: 'critical',
  concurrency: 3,
  attempts: 1,
  backoff: { type: 'fixed', delayMs: 0 },
};

// ADR 0013 "12 over 24 h": BullMQ waits between attempts, so 12 attempts mean 11 waits; 42 s doubled
// 11 times sums to about 23.9 h.
const DAY_LONG_RETRY = exponential('bulk', 10, 12, 42_000);

/** Every queue the platform runs, with its pool, concurrency per worker and retry policy. */
export const QUEUES = {
  'inbound-webhooks': exponential('critical', 10, 10, 2_000),
  'outbox-relay': exponential('critical', 10, 8, 1_000),
  'order-effects': exponential('critical', 10, 8, 1_000),
  dispatch: exponential('dispatch', 6, 5, 5_000),
  notifications: exponential('critical', 10, 6, 10_000),
  'storefront-revalidate': exponential('critical', 5, 5, 1_000),
  domains: exponential('critical', 3, 5, 60_000),
  'auth-email': exponential('critical', 5, 5, 30_000),
  'apply-collection-filters': STOCK,
  'clean-sessions': STOCK,
  'update-search-index': STOCK,
  capi: DAY_LONG_RETRY,
  'outbound-webhooks': DAY_LONG_RETRY,
  integrations: exponential('bulk', 5, 8, 30_000),
  'carrier-polling': exponential('bulk', 5, 3, 10_000),
  analytics: exponential('bulk', 2, 3, 10_000),
  ai: exponential('bulk', 3, 3, 10_000),
  'imports-exports': exponential('bulk', 2, 2, 30_000),
  'asset-derivatives': exponential('bulk', 1, 3, 10_000),
  // Four at once is what the worker's memory holds (docs/ops/capacity.md).
  documents: exponential('documents', 4, 3, 10_000),
  'platform-maintenance': exponential('bulk', 1, 3, 10_000),
  // Collection membership recompute and store reconcile (D2312): an import of thousands of products stays off critical.
  'catalog-effects': exponential('bulk', 3, 8, 1_000),
  // The store reconcile of collections (D2336): a whole-store walk, one at a time per worker; a lost run heals nightly.
  'catalog-reconcile': exponential('bulk', 1, 5, 30_000),
  // The rebuild of one store's storefront projection after a settings change (D3222): a whole-store walk, off critical.
  'storefront-projection': exponential('bulk', 1, 5, 30_000),
} as const satisfies Record<string, QueueSpec>;

export type QueueName = keyof typeof QUEUES;

/** Queues created by Vendure itself; they join the critical pool. */
export const STOCK_VENDURE_QUEUES: readonly QueueName[] = [
  'apply-collection-filters',
  'clean-sessions',
  'update-search-index',
];

const QUEUE_NAMES = new Set<string>(Object.keys(QUEUES));

/** Narrows a string to a registered queue name. */
export function isQueueName(name: string): name is QueueName {
  return QUEUE_NAMES.has(name);
}

/**
 * Queue names a worker of `pool` starts. `all` returns `[]`, which Vendure reads as "every queue".
 */
export function activeQueuesFor(pool: WorkerPool): readonly QueueName[] {
  if (pool === 'all') return [];
  return (Object.keys(QUEUES) as QueueName[]).filter((name) => POOLS_OF[pool].includes(QUEUES[name].pool));
}

/**
 * The most jobs of one queue pool a process runs at once: Vendure's BullMQ strategy starts one BullMQ worker per
 * distinct concurrency value of the pool, and each of them takes jobs of every queue in it.
 */
export function jobsOfPool(pool: QueuePool): number {
  const specs = Object.values(QUEUES).filter((spec) => spec.pool === pool);
  return [...new Set<number>(specs.map((spec) => spec.concurrency))].reduce((sum, each) => sum + each, 0);
}

/** The most jobs a worker of `pool` runs at once (docs/ops/capacity.md). */
export function concurrentJobsOf(pool: WorkerPool): number {
  return POOLS_OF[pool].reduce((jobs, each) => jobs + jobsOfPool(each), 0);
}

/** An export reads this many products at once outside a transaction (catalog-import `EXPORT_READ_BATCH`, D2282). */
export const EXPORT_READ_BURST = 25;
/** The scheduler's tasks and the readiness probe, beside the jobs. */
export const WORKER_HOUSEKEEPING_DB_CONNECTIONS = 2;
/** Database connections a worker keeps beside one per running job (docs/ops/capacity.md). */
export const WORKER_EXTRA_DB_CONNECTIONS = EXPORT_READ_BURST + WORKER_HOUSEKEEPING_DB_CONNECTIONS;

/** Prefixes of durable job ids; BullMQ refuses ids that are integers or contain `:`. */
export const DURABLE_JOB_KINDS = {
  outboxRelay: 'ob',
  outboxDelivery: 'od',
  inboundWebhook: 'iw',
  kekRewrap: 'kek',
  collectionsReconcile: 'crs',
  // The `imports-exports` jobs of catalog-import (D2212).
  catalogImport: 'cim',
  catalogExport: 'cex',
  // The order export of plugins/order-ops (P4.S2), on the same `imports-exports` queue.
  orderExport: 'oex',
  // Parcel dispatch of plugins/carriers (P5.S1), on the `dispatch` queue.
  dispatch: 'dsp',
  // The cancel, validate and refresh of dispatched parcels (P5.S2, D5214), on the same queue.
  parcelAction: 'pac',
  // The status poll of one carrier account in plugins/tracking (P5.S5), on the `carrier-polling` queue.
  carrierPoll: 'cpl',
  // The parcel labels PDF of plugins/tracking (P5.S2, D5217), on the `documents` queue.
  parcelLabels: 'lbl',
  // The storefront revalidation and the projection rebuild of plugins/storefront-api (D3222).
  storefrontRevalidate: 'srv',
  storefrontProjectionRebuild: 'spr',
} as const;
export type DurableJobKind = (typeof DURABLE_JOB_KINDS)[keyof typeof DURABLE_JOB_KINDS];

/** The ending a continuation job id has (`{jobId}-r{n}`, D103); no durable id may end like it. */
const CONTINUATION_LIKE_SUFFIX = /-r\d+$/;

/** Job data every durable queue carries: the id BullMQ must use, and an optional start delay. */
export interface DurableJobData {
  readonly jobId: string;
  readonly delayMs?: number;
}

/** Where a job is in its retries, as a processor sees it. */
export interface JobAttempt {
  /** The number of this run, counting from 1. */
  readonly attempts: number;
  /** The most re-runs after the first one (`attempts` in the queue registry minus one). */
  readonly retries: number;
}

/** True when this run is the job's last: a failure now is final, so the processor should park or fail the work. */
export function isLastAttempt(job: JobAttempt): boolean {
  return job.attempts > job.retries;
}

/** Thrown when a durable job id part is empty or contains `:`. */
export class InvalidDurableJobIdError extends DomainError {
  readonly code = 'queues.invalid-durable-job-id';

  constructor(kind: string) {
    super(`Invalid durable job id part for kind "${kind}"`);
  }
}

/**
 * Builds a durable job id such as `od-7301-demo-log`.
 *
 * @throws {@link InvalidDurableJobIdError} when there is no part, a part is empty or contains `:`, the first part contains `-`,
 * or the id ends in `-r<digits>`: that suffix names a re-queued continuation (`ob-7-r2`), so `od-7-foo-r1` could collide with one.
 */
export function durableJobId(kind: DurableJobKind, ...parts: readonly string[]): string {
  // '-' joins the parts, so a dash in the first part would make two different id tuples collide.
  if (parts.length === 0 || parts[0]?.includes('-') || parts.some((part) => part === '' || part.includes(':'))) {
    throw new InvalidDurableJobIdError(kind);
  }
  const id = [kind, ...parts].join('-');
  if (CONTINUATION_LIKE_SUFFIX.test(id)) throw new InvalidDurableJobIdError(kind);
  return id;
}
