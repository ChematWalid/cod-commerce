import { PlatformQueues } from '@cod/plugin-platform-jobs';
import { DURABLE_JOB_KINDS, durableJobId, type QueueName, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { DispatchJob, DispatchQueuePort } from '../domain/ports/dispatch-job.port';

/** The queue every carrier dispatch runs on (ADR 0013). */
export const DISPATCH_QUEUE = 'dispatch' satisfies QueueName;

/** The queue payload of a parcel (`dsp-<id>`): ids only, and a hint; the row in that business says what is left to do. */
export const dispatchJobOf = (businessId: string, parcelId: string): DispatchJob => ({
  jobId: durableJobId(DURABLE_JOB_KINDS.dispatch, parcelId),
  parcelId,
  businessId,
});

/** {@link DispatchQueuePort} on the platform's queues. */
@Injectable()
export class DispatchQueue implements DispatchQueuePort {
  constructor(private readonly queues: PlatformQueues) {}

  add({ businessId }: TenantScope, parcelId: string): Promise<void> {
    return this.queues.add(DISPATCH_QUEUE, dispatchJobOf(businessId, parcelId));
  }

  later({ businessId, parcelId }: DispatchJob, delayMs: number): Promise<void> {
    // Counted from the clock: BullMQ keeps ended jobs, so an earlier chain's `-r1` would swallow this one.
    const { jobId } = dispatchJobOf(businessId, parcelId);
    const job = { jobId: `${jobId}-r${String(Date.now())}`, businessId, parcelId };
    return this.queues.requeueWithDelay(DISPATCH_QUEUE, job, delayMs);
  }
}
