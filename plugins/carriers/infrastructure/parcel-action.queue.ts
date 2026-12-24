import { PlatformQueues } from '@cod/plugin-platform-jobs';
import { toBusinessId, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { EventBus, type RequestContext, VendureEvent } from '@vendure/core';
import { parcelActionJobOf } from '../application/parcel-actions.service';
import type { ParcelActionAnnouncer, ParcelActionJob, ParcelActionQueuePort } from '../domain/ports/parcel-action.port';
import { carrierSignals } from './carriers.signals';
import { DISPATCH_QUEUE } from './dispatch.queue';
import { contextOf } from './scope-context';

/**
 * Published inside the transaction that opened the actions: Vendure's bus holds an event that carries a transaction's
 * context until it commits, and drops it on a rollback (D104).
 */
export class ParcelActionsOpenedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly jobs: readonly ParcelActionJob[],
  ) {
    super();
  }
}

/** The jobs of parcel actions, on the queue the dispatches use, so both share its pool (D5214). */
@Injectable()
export class ParcelActionQueue implements ParcelActionQueuePort, ParcelActionAnnouncer, OnApplicationBootstrap {
  constructor(
    private readonly queues: PlatformQueues,
    private readonly events: EventBus,
  ) {}

  onApplicationBootstrap(): void {
    this.events.ofType(ParcelActionsOpenedEvent).subscribe(({ jobs }) => {
      void this.enqueue(jobs);
    });
  }

  opened(scope: TenantScope, jobs: readonly ParcelActionJob[]): Promise<void> {
    return this.events.publish(new ParcelActionsOpenedEvent(contextOf(scope), jobs));
  }

  later({ businessId, kind, groupId }: ParcelActionJob, delayMs: number): Promise<void> {
    // Counted from the clock: BullMQ keeps ended jobs, so an earlier chain's `-r1` would swallow this one.
    const job = parcelActionJobOf(toBusinessId(businessId), { kind, groupId });
    const continuation = { ...job, jobId: `${job.jobId}-r${String(Date.now())}` };
    return this.queues.requeueWithDelay(DISPATCH_QUEUE, continuation, delayMs);
  }

  /** The actions are saved, so a queue that is away costs a minute: the reconciler finds them. */
  private async enqueue(jobs: readonly ParcelActionJob[]): Promise<void> {
    const added = await Promise.allSettled(jobs.map((job) => this.queues.add(DISPATCH_QUEUE, job)));
    const lost = added.filter((result) => result.status === 'rejected');
    const [first] = lost;
    if (first === undefined) return;
    const error = first.reason instanceof Error ? first.reason.name : 'unknown';
    carrierSignals.actionsNotQueued({ businessId: jobs[0]?.businessId ?? '', count: lost.length, error });
  }
}
