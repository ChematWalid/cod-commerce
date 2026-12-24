import { PlatformQueues } from '@cod/plugin-platform-jobs';
import { DURABLE_JOB_KINDS, type DurableJobData, durableJobId, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { LabelJobQueue } from '../../domain/ports/label-jobs.port';

/** The bulk queue of PDFs (ADR 0013). */
export const DOCUMENTS_QUEUE = 'documents';

/** The queue payload of a label job; the row says what to print and for whom. */
export interface LabelJobData extends DurableJobData {
  readonly businessId: string;
  readonly labelJobId: string;
  /** The runs used up before the job was put off: a put-off job is a new one to the queue, which counts from 1 again. */
  readonly usedRuns?: number;
}

/** One durable id per row (`lbl-<id>`), so a second add is dropped. */
export const labelJobDataOf = (businessId: string, id: string) => ({
  jobId: durableJobId(DURABLE_JOB_KINDS.parcelLabels, id),
  businessId,
  labelJobId: id,
});

/** {@link LabelJobQueue} on the `documents` queue. */
@Injectable()
export class DocumentsLabelJobQueue implements LabelJobQueue {
  constructor(private readonly queues: PlatformQueues) {}

  async enqueue({ businessId }: TenantScope, id: string): Promise<void> {
    try {
      await this.queues.add<LabelJobData>(DOCUMENTS_QUEUE, labelJobDataOf(businessId, id));
    } catch (error: unknown) {
      // The row is saved, so a queue that is away costs minutes: the reconciler finds it.
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'parcel.labels.not_queued', businessId, id, errorClass }), 'Tracking');
    }
  }
}
