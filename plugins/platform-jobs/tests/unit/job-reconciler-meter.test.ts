import { type MeterProvider, metrics } from '@opentelemetry/api';
import type { QueueName } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { JobReconciler } from '../../application/job-reconciler';
import type { DueJob, ReconcileMeter, ReconcileSource } from '../../domain/reconcile-source';
import { OtelReconcileMeter } from '../../infrastructure/job-reconciler.meter';
import { ManualClock } from '../fakes/manual-clock';

const NOW = new Date('2030-03-10T12:00:00Z');
const OLD = new Date('2030-03-10T11:00:00Z');

const jobOf = (id: string, queue: QueueName, attempts: number): DueJob => ({
  queue,
  data: { jobId: id },
  attempts,
  stuckSince: OLD,
});

describe('the reconciler counters (S3)', () => {
  it('counts requeued and exhausted rows per queue', async () => {
    // Arrange
    const seen: [QueueName, string, number][] = [];
    const meter: ReconcileMeter = { counted: (queue, outcome, count) => seen.push([queue, outcome, count]) };
    const rows = [jobOf('a', 'order-effects', 0), jobOf('b', 'order-effects', 0), jobOf('c', 'dispatch', 99)];
    const source: ReconcileSource = {
      name: 'test',
      findDue: () => Promise.resolve(rows.splice(0)),
      markEnqueued: () => Promise.resolve(),
      markExhausted: () => Promise.resolve(),
    };
    const reconciler = new JobReconciler({
      presence: {
        stateOf: () => Promise.resolve('missing'),
        dueAtOf: () => Promise.resolve(null),
        remove: () => Promise.resolve(),
      },
      queues: { add: () => Promise.resolve() },
      clock: new ManualClock(),
      logger: { error: () => undefined, warn: () => undefined },
      meter,
    });
    reconciler.registerSource(source);

    // Act
    await reconciler.reconcile(NOW);

    // Assert
    expect(seen).toEqual([
      ['order-effects', 'requeued', 2],
      ['dispatch', 'exhausted', 1],
    ]);
  });
});

describe('the reconciler counters when a source cannot record (S3)', () => {
  it('counts nothing for rows the source failed to record, since the next run finds them again', async () => {
    // Arrange
    const seen: string[] = [];
    const rows = [jobOf('a', 'order-effects', 0)];
    const source: ReconcileSource = {
      name: 'test',
      findDue: () => Promise.resolve(rows.splice(0)),
      markEnqueued: () => Promise.reject(new Error('db down')),
      markExhausted: () => Promise.resolve(),
    };
    const reconciler = new JobReconciler({
      presence: {
        stateOf: () => Promise.resolve('missing'),
        dueAtOf: () => Promise.resolve(null),
        remove: () => Promise.resolve(),
      },
      queues: { add: () => Promise.resolve() },
      clock: new ManualClock(),
      logger: { error: () => undefined, warn: () => undefined },
      meter: { counted: (queue) => seen.push(queue) },
    });
    reconciler.registerSource(source);

    // Act
    await reconciler.reconcile(NOW);

    // Assert
    expect(seen).toEqual([]);
  });
});

describe('OtelReconcileMeter', () => {
  const counted: { name: string; value: number; labels: unknown }[] = [];

  beforeAll(() => {
    metrics.setGlobalMeterProvider({
      getMeter: () => ({
        createCounter: (name: string) => ({
          add: (value: number, labels: unknown) => counted.push({ name, value, labels }),
        }),
      }),
    } as unknown as MeterProvider);
  });

  it('adds the count to the requeued or the exhausted counter, labelled by queue only', () => {
    // Arrange
    const meter = new OtelReconcileMeter();

    // Act
    meter.counted('dispatch', 'requeued', 3);
    meter.counted('dispatch', 'exhausted', 1);

    // Assert
    expect(counted).toEqual([
      { name: 'job_reconciler_requeued_total', value: 3, labels: { queue: 'dispatch' } },
      { name: 'job_reconciler_exhausted_total', value: 1, labels: { queue: 'dispatch' } },
    ]);
  });
});
