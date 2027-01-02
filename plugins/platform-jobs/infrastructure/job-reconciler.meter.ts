import type { QueueName } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { quietly } from '../domain/quietly';
import { JOBS_METER_NAME, RECONCILER_EXHAUSTED_METRIC, RECONCILER_REQUEUED_METRIC } from '../domain/constants';
import type { ReconcileMeter, ReconcileOutcome } from '../domain/reconcile-source';

/**
 * {@link ReconcileMeter} as the OTel counters `job_reconciler_requeued_total{queue, source}` and
 * `job_reconciler_exhausted_total{queue, source}` on the platform meter (ADR 0015, S3, D6362).
 */
export class OtelReconcileMeter implements ReconcileMeter {
  private readonly counters = new Map<string, Counter>();

  counted(queue: QueueName, outcome: ReconcileOutcome, count: number, source: string): void {
    quietly(() => {
      this.counter(outcome).add(count, { queue, source });
    });
  }

  seed(source: string, queues: readonly QueueName[]): void {
    for (const queue of queues) {
      this.counted(queue, 'requeued', 0, source);
      this.counted(queue, 'exhausted', 0, source);
    }
  }

  private counter(outcome: ReconcileOutcome): Counter {
    const name = outcome === 'requeued' ? RECONCILER_REQUEUED_METRIC : RECONCILER_EXHAUSTED_METRIC;
    let counter = this.counters.get(name);
    if (counter === undefined) {
      counter = metrics
        .getMeter(JOBS_METER_NAME)
        .createCounter(name, { description: `Jobs the reconciler ${outcome}` });
      this.counters.set(name, counter);
    }
    return counter;
  }
}
