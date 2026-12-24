import { PlatformQueues } from '@cod/plugin-platform-jobs';
import { DURABLE_JOB_KINDS, type DurableJobData, durableJobId, type QueueName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { PolledAccount, PollQueue } from '../../domain/ports/poll.port';

/** The bulk queue of status polls (ADR 0013). */
export const CARRIER_POLLING_QUEUE = 'carrier-polling' satisfies QueueName;

/** The queue payload of a poll: which account; the rows say which parcels are due. */
export interface PollJob extends DurableJobData {
  readonly accountId: string;
  readonly businessId: string;
  readonly system: string;
  /** The tick that asked for the poll, in milliseconds. */
  readonly tick: number;
}

/** {@link PollQueue} on the platform's queues. */
@Injectable()
export class CarrierPollQueue implements PollQueue {
  constructor(private readonly queues: PlatformQueues) {}

  add({ accountId, businessId, system }: PolledAccount, tick: Date): Promise<void> {
    const jobId = durableJobId(DURABLE_JOB_KINDS.carrierPoll, accountId, String(tick.getTime()));
    return this.queues.add<PollJob>(CARRIER_POLLING_QUEUE, {
      jobId,
      accountId,
      businessId,
      system,
      tick: tick.getTime(),
    });
  }
}
