import { toBusinessId } from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BullQueues } from '../../../platform-jobs/tests/fakes/bull-queues';
import { DispatchQueue, dispatchJobOf } from '../../infrastructure/dispatch.queue';

const BUSINESS = toBusinessId('9');

describe('DispatchQueue on a real BullMQ', () => {
  let queues: BullQueues;

  beforeAll(() => {
    queues = new BullQueues();
  });

  afterAll(async () => {
    await queues.close();
  });

  it('puts a parcel off again though BullMQ still keeps the continuation of an earlier chain', async () => {
    // Arrange: the reconciler started the parcel's chain anew, so its first job is put off a second time
    const queue = new DispatchQueue(queues);
    const job = dispatchJobOf(BUSINESS, '5');
    await queue.later(job, 0);
    const [earlier] = await queues.queue.getJobs();
    await queues.complete(earlier?.id ?? '');

    // Act
    await queue.later(job, 60_000);

    // Assert
    const [next, ...more] = await queues.queue.getDelayed();
    expect(more).toEqual([]);
    expect(next?.data).toMatchObject({ parcelId: '5', businessId: BUSINESS });
    expect(await earlier?.getState()).toBe('completed');
  });
});
