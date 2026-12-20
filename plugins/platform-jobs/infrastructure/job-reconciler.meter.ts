import type { QueueName } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { JOBS_METER_NAME, RECONCILER_EXHAUSTED_METRIC, RECONCILER_REQUEUED_METRIC } from '../domain/constants';
import type { ReconcileMeter } from '../domain/reconcile-source';

/**
 * {@link ReconcileMeter} as the OTel counters `job_reconciler_requeued_total{queue}` and
 * `job_reconciler_exhausted_total{queue}` on the platform meter (ADR 0015, S3). `queue` is a registered queue name.
 */
export class OtelReconcileMeter implements ReconcileMeter {
  private readonly counters = new Map<string, Counter>();

  /** Adds `count` to the requeued or the exhausted counter of `queue`. */
  counted(queue: QueueName, outcome: 'requeued' | 'exhausted', count: number): void {
    const name = outcome === 'requeued' ? RECONCILER_REQUEUED_METRIC : RECONCILER_EXHAUSTED_METRIC;
    let counter = this.counters.get(name);
    if (counter === undefined) {
      counter = metrics
        .getMeter(JOBS_METER_NAME)
        .createCounter(name, { description: `Jobs the reconciler ${outcome}` });
      this.counters.set(name, counter);
    }
    counter.add(count, { queue });
  }
}
