import { type QueueName } from '@cod/shared';
import { type Attributes, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  BREAKER_CHANGES_METRIC,
  JOB_DURATION_BUCKETS_SECONDS,
  JOBS_METER_NAME,
  SEMAPHORE_DENIALS_METRIC,
  SEMAPHORE_LOG_INTERVAL_MS,
  TASK_METRICS,
  TASK_RESULTS,
} from '../domain/constants';
import { quietly } from '../domain/quietly';

const LOG_CONTEXT = 'PlatformJobs';
const MS_PER_SECOND = 1000;
const lastSaturationLog = new Map<QueueName, number>();

// The meter is asked each time: these events are rare, and the SDK keeps one instrument per name.
const count = (name: string, attributes: Attributes): void => {
  metrics.getMeter(JOBS_METER_NAME).createCounter(name).add(1, attributes);
};

/** Starts every task's run series at 0: a series that first appears at 1 has no `increase()` for an alert to see. */
export function seedTaskRuns(tasks: readonly string[]): void {
  quietly(() => {
    const runs = metrics.getMeter(JOBS_METER_NAME).createCounter(TASK_METRICS.runs);
    for (const task of tasks) for (const result of TASK_RESULTS) runs.add(0, { task, result });
  });
}

/** One finished run of a scheduled task. */
export function taskRan(task: string, result: (typeof TASK_RESULTS)[number], startedAt: number): void {
  quietly(() => {
    count(TASK_METRICS.runs, { task, result });
    metrics
      .getMeter(JOBS_METER_NAME)
      .createHistogram(TASK_METRICS.duration, {
        unit: 's',
        advice: { explicitBucketBoundaries: [...JOB_DURATION_BUCKETS_SECONDS] },
      })
      .record((Date.now() - startedAt) / MS_PER_SECOND, { task });
  });
}

/** A circuit breaker opened or closed. `breaker` is the provider's name. */
export function breakerChanged(breaker: string, to: 'open' | 'closed'): void {
  quietly(() => {
    count(BREAKER_CHANGES_METRIC, { breaker, to });
    const event = to === 'open' ? 'jobs.breaker.opened' : 'jobs.breaker.closed';
    Logger.warn(JSON.stringify({ event, breaker }), LOG_CONTEXT);
  });
}

/** A job turned away by its business's semaphore; logged at most once a minute per queue. */
export function semaphoreDenied(queue: QueueName, now: number): void {
  quietly(() => {
    count(SEMAPHORE_DENIALS_METRIC, { queue });
    if (now - (lastSaturationLog.get(queue) ?? -SEMAPHORE_LOG_INTERVAL_MS) < SEMAPHORE_LOG_INTERVAL_MS) return;
    lastSaturationLog.set(queue, now);
    Logger.warn(JSON.stringify({ event: 'jobs.semaphore.saturated', queue }), LOG_CONTEXT);
  });
}
