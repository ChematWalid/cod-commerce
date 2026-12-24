import { type BusinessSemaphore, SemaphoreBusyError } from '@cod/plugin-platform-jobs';
import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { type LabelJobData, labelJobDataOf } from '../../infrastructure/labels/label-job.queue';
import { LabelJobRegistration } from '../../infrastructure/labels/label-job.registration';

type Process = (data: LabelJobData, attempt: { attempts: number; retries: number }) => Promise<void>;

/** The queue's processor over a semaphore that behaves as `withBusinessSemaphore`. */
function processorOver(withBusinessSemaphore: BusinessSemaphore['withBusinessSemaphore']) {
  const run = vi.fn(() => Promise.resolve());
  const touch = vi.fn(() => Promise.resolve());
  const requeueWithDelay = vi.fn(() => Promise.resolve());
  let process: Process = () => Promise.reject(new Error('nothing defined the queue'));
  const queues = { define: (_name: string, processor: Process) => (process = processor), requeueWithDelay };
  const registration = new LabelJobRegistration(
    queues as never,
    { registerSource: vi.fn() } as never,
    { run } as never,
    {} as never,
    { withBusinessSemaphore },
    { touch } as never,
  );
  registration.onModuleInit();
  return {
    run,
    touch,
    requeueWithDelay,
    process: (more: object = {}, attempts = 1) => process({ ...data, ...more }, { attempts, retries: 2 }),
  };
}

const data = labelJobDataOf('9', '41');
const scope = { businessId: toBusinessId('9') };

describe("the label jobs' queue", () => {
  it('runs one job of a business at a time', async () => {
    // Arrange
    const asked: unknown[] = [];
    const { process, run, requeueWithDelay } = processorOver((key, limit, work) => {
      asked.push([key, limit]);
      return work();
    });

    // Act
    await process();

    // Assert
    expect(asked).toEqual([[{ queue: 'documents', ...scope }, 1]]);
    expect(run).toHaveBeenCalledWith(scope, '41', false);
    expect(requeueWithDelay).not.toHaveBeenCalled();
  });

  it('asks again later while another job of the business runs, and keeps the waiting row fresh', async () => {
    const { process, run, touch, requeueWithDelay } = processorOver(() =>
      Promise.reject(new SemaphoreBusyError(7_000)),
    );

    await process();

    expect(run).not.toHaveBeenCalled();
    expect(touch).toHaveBeenCalledWith(scope, '41', expect.any(Date));
    expect(requeueWithDelay).toHaveBeenCalledWith('documents', { ...data, usedRuns: 0 }, 7_000);
  });

  it('counts the runs before a job was put off, so that one put off again and again still ends', async () => {
    // Arrange
    const busy = processorOver(() => Promise.reject(new SemaphoreBusyError(7_000)));
    const free = processorOver((_key, _limit, work) => work());

    // Act: put off at its second run, then run as a new job
    await busy.process({ usedRuns: 1 }, 2);
    await free.process({ usedRuns: 2 }, 1);

    // Assert
    expect(busy.requeueWithDelay).toHaveBeenCalledWith('documents', { ...data, usedRuns: 2 }, 7_000);
    expect(free.run).toHaveBeenCalledWith(scope, '41', true);
  });
});
