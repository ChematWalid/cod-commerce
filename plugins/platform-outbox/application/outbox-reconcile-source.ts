import { DURABLE_JOB_KINDS, durableJobId, type QueueName, toBusinessId } from '@cod/shared';
import {
  OUTBOX_EXHAUSTED_ERROR,
  OUTBOX_RECONCILE_SOURCE,
  OUTBOX_SWEEP_AFTER_MS,
  OUTBOX_SWEEP_WINDOW_MS,
} from '../domain/constants';
import type { OutboxDeliveryKey } from '../domain/outbox-event';
import type { OutboxConsumerRegistry } from './consumer-registry';
import type { DueDeliveryRow, OutboxDueScanPort, OutboxEnvironment, OutboxPorts, OutboxScopesPort } from './ports';

/** One open delivery as the reconciler of `platform-jobs` takes it; the shape matches its `DueJob`. */
export interface DueDeliveryJob {
  readonly queue: QueueName;
  readonly data: {
    readonly jobId: string;
    readonly outboxId: string;
    readonly createdAt: string;
    readonly businessId: string;
    readonly consumer: string;
  };
  readonly attempts: number;
  readonly stuckSince: Date;
  readonly nextAttemptAt: Date | null;
}

const keyOf = (job: DueDeliveryJob): OutboxDeliveryKey => ({
  createdAt: new Date(job.data.createdAt),
  outboxId: job.data.outboxId,
  consumer: job.data.consumer,
});

const cursorOf = (job: DueDeliveryJob): DueDeliveryRow => ({
  createdAt: new Date(job.data.createdAt),
  outboxId: job.data.outboxId,
  consumer: job.data.consumer,
  businessId: job.data.businessId,
  attempts: job.attempts,
  stuckSince: job.stuckSince,
  nextAttemptAt: job.nextAttemptAt,
});

/**
 * The outbox's rows for the job reconciler (D105): every `pending` or `enqueued` delivery that has been quiet for a
 * minute. The reconciler decides from BullMQ what to do; this class finds the rows and records the outcome.
 */
export class OutboxReconcileSource {
  readonly name = OUTBOX_RECONCILE_SOURCE;
  private readonly warnedOf = new Set<string>();

  constructor(
    private readonly scan: OutboxDueScanPort,
    private readonly ports: OutboxPorts,
    private readonly registry: OutboxConsumerRegistry,
    private readonly environment: OutboxEnvironment,
  ) {}

  get queues(): readonly QueueName[] {
    return this.registry.queueNames();
  }

  /**
   * Up to `limit` jobs after `after`. A row naming a consumer unknown here (renamed or removed in a deploy) is skipped
   * but still moved past, so the scan reads on until the batch is full or the table is spent; a short batch therefore
   * means the end, as the reconciler takes it.
   */
  async findDue(now: Date, limit: number, after?: DueDeliveryJob): Promise<readonly DueDeliveryJob[]> {
    if (after === undefined) this.warnedOf.clear();
    const since = new Date(now.getTime() - OUTBOX_SWEEP_WINDOW_MS);
    const touchedBefore = new Date(now.getTime() - OUTBOX_SWEEP_AFTER_MS);
    const jobs: DueDeliveryJob[] = [];
    let cursor: DueDeliveryRow | undefined = after === undefined ? undefined : cursorOf(after);
    while (jobs.length < limit) {
      const want = limit - jobs.length;
      const rows = await this.scan.dueDeliveries(since, touchedBefore, want, cursor);
      for (const row of rows) {
        const job = this.toJob(row);
        if (job !== null) jobs.push(job);
      }
      const last = rows[rows.length - 1];
      if (rows.length < want || last === undefined) break;
      cursor = last;
    }
    return jobs;
  }

  async markEnqueued(jobs: readonly DueDeliveryJob[], now: Date): Promise<void> {
    await this.perBusiness(jobs, (scope, job) => this.ports.store.markReenqueued(scope, keyOf(job), now));
  }

  async markExhausted(job: DueDeliveryJob, now: Date): Promise<boolean> {
    const { outboxId, consumer, businessId } = job.data;
    const outcome = { status: 'failed', lastError: OUTBOX_EXHAUSTED_ERROR } as const;
    const ended = await this.ports.scopes.plain(toBusinessId(businessId), (scope) =>
      this.ports.store.finishDelivery(scope, keyOf(job), outcome, now),
    );
    if (!ended) return false;
    this.environment.meter?.delivered(consumer, outcome.status);
    this.environment.logger.error(
      `Outbox delivery ${outboxId}:${consumer} of business ${businessId} failed: attempts exhausted`,
    );
    return true;
  }

  private toJob(row: DueDeliveryRow): DueDeliveryJob | null {
    let queue: QueueName;
    try {
      queue = this.registry.get(row.consumer).queue;
    } catch {
      this.warnUnknown(row);
      return null;
    }
    return {
      queue,
      data: {
        jobId: durableJobId(DURABLE_JOB_KINDS.outboxDelivery, row.outboxId, row.consumer),
        outboxId: row.outboxId,
        createdAt: row.createdAt.toISOString(),
        businessId: row.businessId,
        consumer: row.consumer,
      },
      attempts: row.attempts,
      stuckSince: row.stuckSince,
      nextAttemptAt: row.nextAttemptAt,
    };
  }

  /** Once per consumer and run: each of its events would say the same every 5 minutes. */
  private warnUnknown({ outboxId, consumer }: DueDeliveryRow): void {
    if (this.warnedOf.has(consumer)) return;
    this.warnedOf.add(consumer);
    this.environment.logger.warn(`Outbox delivery ${outboxId} names consumer ${consumer}, unknown here`);
  }

  private async perBusiness(
    jobs: readonly DueDeliveryJob[],
    apply: (scope: Parameters<Parameters<OutboxScopesPort['plain']>[1]>[0], job: DueDeliveryJob) => Promise<void>,
  ): Promise<void> {
    for (const job of jobs) {
      try {
        await this.ports.scopes.plain(toBusinessId(job.data.businessId), (scope) => apply(scope, job));
      } catch (error: unknown) {
        this.environment.logger.error(
          `Outbox delivery ${job.data.outboxId}:${job.data.consumer} of business ${job.data.businessId} could not be recorded: ${error instanceof Error ? error.name : typeof error}`,
        );
      }
    }
  }
}
