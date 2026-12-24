import {
  BusinessSemaphore,
  isLastAttempt,
  type JobAttempt,
  JobReconciler,
  PlatformQueues,
  SemaphoreBusyError,
} from '@cod/plugin-platform-jobs';
import { toBusinessId } from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { RunLabelJobService } from '../../application/run-label-job.service';
import { trackingSignals } from '../tracking.signals';
import { RUNNING_LABEL_JOBS_MAX } from '../../domain/constants';
import { DOCUMENTS_QUEUE, type LabelJobData } from './label-job.queue';
import { LabelJobReconcileSource } from './label-job.reconcile-source';
import { LabelJobRepository } from './label-job.repository';

/** Starts the worker side: the queue's processor and the reconciler's source. */
@Injectable()
export class LabelJobRegistration implements OnModuleInit {
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the job holds
  constructor(
    private readonly queues: PlatformQueues,
    private readonly reconciler: JobReconciler,
    private readonly runner: RunLabelJobService<RequestContext>,
    private readonly source: LabelJobReconcileSource,
    private readonly semaphore: BusinessSemaphore,
    private readonly jobs: LabelJobRepository,
  ) {}

  onModuleInit(): void {
    trackingSignals.start();
    this.queues.define<LabelJobData>(DOCUMENTS_QUEUE, (data, attempt) => this.process(data, attempt));
    this.reconciler.registerSource(this.source);
  }

  /** While another job of the business runs, this one is asked again later instead of holding a slot (D103). */
  private async process(data: LabelJobData, { attempts, retries }: JobAttempt): Promise<void> {
    const runs = (data.usedRuns ?? 0) + attempts;
    const scope = { businessId: toBusinessId(data.businessId) };
    const key = { queue: DOCUMENTS_QUEUE, ...scope } as const;
    try {
      await this.semaphore.withBusinessSemaphore(key, RUNNING_LABEL_JOBS_MAX, () =>
        this.runner.run(scope, data.labelJobId, isLastAttempt({ attempts: runs, retries })),
      );
    } catch (error) {
      if (!(error instanceof SemaphoreBusyError)) throw error;
      // Its row stays fresh, so the reconciler does not take the waiting job for a lost one.
      await this.jobs.touch(scope, data.labelJobId, new Date());
      await this.queues.requeueWithDelay(DOCUMENTS_QUEUE, { ...data, usedRuns: runs - 1 }, error.retryAfterMs);
    }
  }
}
