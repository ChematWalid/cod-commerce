import { randomUUID } from 'node:crypto';
import type { DurableJobData } from '@cod/shared';
import type { Job } from '@vendure/core';
import { Queue, Worker } from 'bullmq';
import { PlatformQueues } from '../../application/platform-queues';
import { bullMqJobOptions } from '../../infrastructure/job-options';
import { testValkeyUrl } from './valkey-fixture';

/** {@link PlatformQueues} on one real BullMQ queue with the platform's job options and no Vendure server. */
export class BullQueues extends PlatformQueues {
  private readonly name = `test-${randomUUID()}`;
  private readonly connection: { host: string; port: number; db: number };
  readonly queue: Queue;

  constructor() {
    super();
    const url = new URL(testValkeyUrl());
    this.connection = { host: url.hostname, port: Number(url.port), db: Number(url.pathname.slice(1)) };
    this.queue = new Queue(this.name, { connection: this.connection });
  }

  define(): void {
    throw new Error('the test runs its jobs with `complete`');
  }

  async add(name: Parameters<PlatformQueues['add']>[0], data: DurableJobData): Promise<void> {
    await this.queue.add('job', data, bullMqJobOptions()(name, { data } as unknown as Job));
  }

  /** Runs the job `jobId`, which BullMQ then keeps as completed. */
  async complete(jobId: string): Promise<void> {
    const worker = new Worker(this.name, () => Promise.resolve(), { connection: this.connection });
    await new Promise<void>((resolve) => {
      worker.on('completed', (job) => {
        if (job.id === jobId) resolve();
      });
    });
    await worker.close();
  }

  async close(): Promise<void> {
    await this.queue.obliterate({ force: true });
    await this.queue.close();
  }
}
