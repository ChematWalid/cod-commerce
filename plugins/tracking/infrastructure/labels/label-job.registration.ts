import { isLastAttempt, JobReconciler, PlatformQueues } from '@cod/plugin-platform-jobs';
import { toBusinessId } from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { RunLabelJobService } from '../../application/run-label-job.service';
import { trackingSignals } from '../tracking.signals';
import { DOCUMENTS_QUEUE, type LabelJobData } from './label-job.queue';
import { LabelJobReconcileSource } from './label-job.reconcile-source';

/** Starts the worker side: the queue's processor and the reconciler's source. */
@Injectable()
export class LabelJobRegistration implements OnModuleInit {
  constructor(
    private readonly queues: PlatformQueues,
    private readonly reconciler: JobReconciler,
    private readonly runner: RunLabelJobService<RequestContext>,
    private readonly source: LabelJobReconcileSource,
  ) {}

  onModuleInit(): void {
    trackingSignals.start();
    this.queues.define<LabelJobData>(DOCUMENTS_QUEUE, ({ businessId, labelJobId }, attempt) =>
      this.runner.run({ businessId: toBusinessId(businessId) }, labelJobId, isLastAttempt(attempt)),
    );
    this.reconciler.registerSource(this.source);
  }
}
