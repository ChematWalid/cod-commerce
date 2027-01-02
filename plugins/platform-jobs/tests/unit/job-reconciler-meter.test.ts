import { type MeterProvider, metrics } from '@opentelemetry/api';
import type { QueueName } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { JobReconciler } from '../../application/job-reconciler';
import type { DueJob, ReconcileSource } from '../../domain/reconcile-source';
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

type Counted = [QueueName, string, number, string];

/** A reconciler over `source`, every job lost, and what its meter was told. */
function reconcilerOver(source: Partial<ReconcileSource> & { rows: DueJob[] }) {
  const seen: Counted[] = [];
  const errors: string[] = [];
  const reconciler = new JobReconciler({
    presence: {
      stateOf: () => Promise.resolve('missing'),
      dueAtOf: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
    },
    queues: { add: () => Promise.resolve() },
    clock: new ManualClock(),
    logger: { error: (message) => errors.push(message), warn: () => undefined },
    meter: {
      counted: (...counted) => seen.push(counted),
      seed: (name, queues) => seen.push(...queues.map((queue): Counted => [queue, 'seeded', 0, name])),
    },
  });
  const { rows } = source;
  reconciler.registerSource({
    name: 'test',
    queues: [],
    findDue: () => Promise.resolve(rows.splice(0)),
    markEnqueued: () => Promise.resolve(),
    markExhausted: () => Promise.resolve(true),
    ...source,
  });
  return { reconciler, seen, errors };
}

describe('the reconciler counters (S3)', () => {
  it('counts requeued and exhausted rows per queue and source', async () => {
    // Arrange
    const rows = [jobOf('a', 'order-effects', 0), jobOf('b', 'order-effects', 0), jobOf('c', 'dispatch', 99)];
    const { reconciler, seen } = reconcilerOver({ rows });

    // Act
    await reconciler.reconcile(NOW);

    // Assert
    expect(seen).toEqual([
      ['order-effects', 'requeued', 2, 'test'],
      ['dispatch', 'exhausted', 1, 'test'],
    ]);
  });

  it('starts the counts of a source on its queues when it is registered', () => {
    // Act
    const { seen } = reconcilerOver({ rows: [], name: 'labels', queues: ['documents', 'dispatch'] });

    // Assert
    expect(seen).toEqual([
      ['documents', 'seeded', 0, 'labels'],
      ['dispatch', 'seeded', 0, 'labels'],
    ]);
  });

  it('counts only the rows a source really ended, though one failed and one had ended already', async () => {
    // Arrange
    const rows = ['failing', 'over', 'good'].map((id) => jobOf(id, 'dispatch', 99));
    const markExhausted = ({ data: { jobId } }: DueJob) =>
      jobId === 'failing' ? Promise.reject(new Error('secret=hunter2')) : Promise.resolve(jobId === 'good');
    const { reconciler, seen, errors } = reconcilerOver({ rows, markExhausted });

    // Act
    const result = await reconciler.reconcile(NOW);

    // Assert
    expect(result).toEqual({ reenqueued: 0, exhausted: 1 });
    expect(seen).toEqual([['dispatch', 'exhausted', 1, 'test']]);
    expect(errors).toEqual(['Reconciler could not end failing of test: Error']);
  });

  it('counts nothing for rows the source failed to record, since the next run finds them again', async () => {
    // Arrange
    const markEnqueued = () => Promise.reject(new Error('db down'));
    const { reconciler, seen } = reconcilerOver({ rows: [jobOf('a', 'order-effects', 0)], markEnqueued });

    // Act
    await reconciler.reconcile(NOW);

    // Assert
    expect(seen).toEqual([]);
  });
});

describe('OtelReconcileMeter', () => {
  const counted: { name: string; value: number; labels: unknown }[] = [];

  beforeEach(() => {
    counted.length = 0;
    metrics.setGlobalMeterProvider({
      getMeter: () => ({
        createCounter: (name: string) => ({
          add: (value: number, labels: unknown) => counted.push({ name, value, labels }),
        }),
      }),
    } as unknown as MeterProvider);
  });

  it('adds the count to the requeued or the exhausted counter, labelled by queue and source', () => {
    // Arrange
    const meter = new OtelReconcileMeter();

    // Act
    meter.counted('dispatch', 'requeued', 3, 'parcel-actions');
    meter.counted('dispatch', 'exhausted', 1, 'parcel-actions');

    // Assert
    const labels = { queue: 'dispatch', source: 'parcel-actions' };
    expect(counted).toEqual([
      { name: 'job_reconciler_requeued_total', value: 3, labels },
      { name: 'job_reconciler_exhausted_total', value: 1, labels },
    ]);
  });

  it('starts both counters at 0, so the first job given up on shows as an increase', () => {
    // Act
    new OtelReconcileMeter().seed('parcel-labels', ['documents']);

    // Assert
    const labels = { queue: 'documents', source: 'parcel-labels' };
    expect(counted).toEqual([
      { name: 'job_reconciler_requeued_total', value: 0, labels },
      { name: 'job_reconciler_exhausted_total', value: 0, labels },
    ]);
  });
});
