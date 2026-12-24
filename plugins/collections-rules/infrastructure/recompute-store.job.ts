import {
  BusinessSemaphore,
  PLATFORM_CLOCK,
  type PlatformClock,
  PlatformQueues,
  SemaphoreBusyError,
  semaphoreRetryDelayMs,
} from '@cod/plugin-platform-jobs';
import {
  DURABLE_JOB_KINDS,
  type DurableJobData,
  DomainError,
  durableJobId,
  isSnowflake,
  NORMAL_FORM_VERSION,
  type QueueName,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { z } from 'zod';
import { RecomputeStoreService } from '../application/recompute-store.service';
import { COLLECTION_SIGNALS, ID_GENERATOR } from '../application/tokens';
import type { CollectionSignalsPort } from '../domain/ports/collection-signals.port';
import type { IdGeneratorPort } from '../domain/ports/id-generator.port';
import { asOperationContext } from '../domain/ports/operation-context';
import type { ReconcileReason, StoreReconcileQueuePort } from '../domain/ports/store-reconcile.port';
import type { StoreScope } from '../domain/store-scope';
import { msUntilNextUtcHour, utcDayKey, utcHourKey } from '../domain/utc-time-keys';
import { StoreChannelContexts } from './store-channel-context';

/** The queue of the store reconcile job `collections.recompute-store` (D2336, ADR 0013 amendment). */
export const RECONCILE_QUEUE: QueueName = 'catalog-reconcile';
const LOG_CONTEXT = 'CollectionsRecomputeStoreJob';
/** At most one whole-store walk per business at a time (ADR 0013 amendment, fairness rule a). */
const RECONCILES_PER_BUSINESS = 1;

/** The job's payload: ids only (ADR 0013 amendment, rule d). */
interface RecomputeStoreJobData extends DurableJobData {
  readonly businessId: string;
  readonly storeId: string;
}

const jobDataSchema = z.object({
  jobId: z.string().min(1),
  delayMs: z.number().optional(),
  businessId: z.string().refine(isSnowflake),
  storeId: z.string().refine(isSnowflake),
});

/**
 * {@link StoreReconcileQueuePort} on the platform's durable queues. A bootstrap or nightly reconcile has one id per
 * store and version or UTC day, so a repeat is ignored. Failed deliveries of one store share one id per UTC hour: a
 * systemic failure during an import would otherwise queue one whole-store walk per product. That job starts at the
 * next UTC hour, after every failure its id merges, and reads the latest rules and facts once it holds the store
 * lock, so no failure of the hour is left without a run. A save always queues a new run, since the store may have
 * changed after a started one read it.
 */
@Injectable()
export class PlatformStoreReconcileQueue implements StoreReconcileQueuePort {
  constructor(
    private readonly queues: PlatformQueues,
    @Inject(ID_GENERATOR) private readonly ids: IdGeneratorPort,
    @Inject(PLATFORM_CLOCK) private readonly clock: PlatformClock,
  ) {}

  enqueue(scope: StoreScope, reason: ReconcileReason): Promise<void> {
    const data: RecomputeStoreJobData = {
      jobId: durableJobId(DURABLE_JOB_KINDS.collectionsReconcile, scope.storeId, this.runKeyOf(reason)),
      businessId: scope.businessId,
      storeId: scope.storeId,
      ...(reason === 'delivery' ? { delayMs: msUntilNextUtcHour(this.clock.now()) } : {}),
    };
    return this.queues.add(RECONCILE_QUEUE, data);
  }

  private runKeyOf(reason: ReconcileReason): string {
    if (reason === 'version') return `v${String(NORMAL_FORM_VERSION)}`;
    if (reason === 'nightly') return `n${utcDayKey(this.clock.now())}`;
    if (reason === 'delivery') return `d${utcHourKey(this.clock.now())}`;
    return this.ids.next();
  }
}

/** A domain error's code, else the error's class: never its message, which may quote row data. */
function errorCodeOf(error: unknown): string {
  if (error instanceof DomainError) return error.code;
  return error instanceof Error ? error.name : typeof error;
}

/** The processor of `collections.recompute-store`: rebuilds one store's automatic collections on its channel. */
@Injectable()
export class RecomputeStoreJob implements OnModuleInit {
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the job holds
  constructor(
    private readonly queues: PlatformQueues,
    private readonly semaphore: BusinessSemaphore,
    private readonly storeContexts: StoreChannelContexts,
    private readonly stores: RecomputeStoreService,
    @Inject(COLLECTION_SIGNALS) private readonly signals: CollectionSignalsPort,
  ) {}

  onModuleInit(): void {
    this.queues.define<RecomputeStoreJobData>(RECONCILE_QUEUE, (data) => this.process(data));
  }

  /** A busy business re-queues the job with jitter instead of holding a worker (D103). */
  private async process(data: RecomputeStoreJobData): Promise<void> {
    const parsed = jobDataSchema.safeParse(data);
    if (!parsed.success) {
      Logger.error(`Store reconcile job ${data.jobId} dropped: its payload is malformed`, LOG_CONTEXT);
      this.signals.recomputed('dropped', data.jobId, 'malformed-payload');
      return;
    }
    const scope: StoreScope = {
      businessId: toBusinessId(parsed.data.businessId),
      storeId: toStoreId(parsed.data.storeId),
    };
    const key = { queue: RECONCILE_QUEUE, businessId: scope.businessId };
    try {
      await this.semaphore.withBusinessSemaphore(key, RECONCILES_PER_BUSINESS, () => this.run(data.jobId, scope));
    } catch (error) {
      if (!(error instanceof SemaphoreBusyError)) throw error;
      await this.queues.requeueWithDelay(RECONCILE_QUEUE, data, semaphoreRetryDelayMs(Math.random));
    }
  }

  private async run(jobId: string, scope: StoreScope): Promise<void> {
    try {
      this.signals.recomputed(await this.signals.recomputeStore(() => this.rebuild(scope)), jobId);
    } catch (error) {
      this.signals.recomputed('failed', jobId, errorCodeOf(error));
      throw error;
    }
  }

  private async rebuild(scope: StoreScope): Promise<'done' | 'skipped'> {
    const onStore = await this.storeContexts.forJob(scope.businessId, scope.storeId);
    if (onStore === undefined) {
      Logger.info(
        `Store ${scope.storeId} of business ${scope.businessId} is missing or archived: no reconcile`,
        LOG_CONTEXT,
      );
      return 'skipped';
    }
    const rebuilt = await this.stores.run(asOperationContext(onStore), scope);
    Logger.verbose(`Store ${scope.storeId} reconciled: ${String(rebuilt)} automatic collections rebuilt`, LOG_CONTEXT);
    return 'done';
  }
}
