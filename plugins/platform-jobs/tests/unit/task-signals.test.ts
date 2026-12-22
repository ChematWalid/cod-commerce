import { type MeterProvider, metrics } from '@opentelemetry/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { breakerChanged, seedTaskRuns, semaphoreDenied, taskRan } from '../../infrastructure/platform-jobs.signals';

const counted: { name: string; value: number; labels: unknown }[] = [];
const instrument = (name: string) => {
  const record = (value: number, labels: unknown) => counted.push({ name, value, labels });
  return { add: record, record };
};

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({ createCounter: instrument, createHistogram: instrument }),
  } as unknown as MeterProvider);
});

describe('the scheduler, breaker and semaphore signals (issue 556)', () => {
  it('seeds a task at 0 and counts runs, breaker changes and denials under bounded labels', () => {
    // Act
    seedTaskRuns(['outbox-sweeper']);
    taskRan('outbox-sweeper', 'failed', Date.now());
    breakerChanged('yalidine', 'open');
    semaphoreDenied('dispatch', 0);

    // Assert
    expect(counted.filter((entry) => entry.name !== 'scheduler_task_duration_seconds')).toEqual([
      { name: 'scheduler_task_runs_total', value: 0, labels: { task: 'outbox-sweeper', result: 'ok' } },
      { name: 'scheduler_task_runs_total', value: 0, labels: { task: 'outbox-sweeper', result: 'failed' } },
      { name: 'scheduler_task_runs_total', value: 1, labels: { task: 'outbox-sweeper', result: 'failed' } },
      { name: 'breaker_state_changes_total', value: 1, labels: { breaker: 'yalidine', to: 'open' } },
      { name: 'business_semaphore_denials_total', value: 1, labels: { queue: 'dispatch' } },
    ]);
  });
});
