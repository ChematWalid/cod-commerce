import { quietly } from '@cod/plugin-platform-jobs';
import { type Counter, type Histogram, metrics } from '@opentelemetry/api';
import type { DeliveryResult, HandledDelivery, OutboxDeliveryMeter } from '../application/ports';
import {
  DELIVERY_ATTEMPTS_BUCKETS,
  DELIVERY_RESULTS,
  DELIVERY_SECONDS_BUCKETS,
  OUTBOX_DELIVERIES_METRIC,
  OUTBOX_METER_NAME,
  OUTBOX_METRICS,
  UNKNOWN_CONSUMER,
} from '../domain/constants';

/**
 * {@link OutboxDeliveryMeter} on the platform meter (S7, issue 555). `consumer` and `topic` are registered names
 * (bounded by their registries), never ids. No method throws: a lost count must not fail a delivery.
 */
export class OtelOutboxDeliveryMeter implements OutboxDeliveryMeter {
  private readonly counters = new Map<string, Counter>();
  private readonly histograms = new Map<string, Histogram>();

  delivered(consumer: string, result: DeliveryResult): void {
    quietly(() => {
      this.counter(OUTBOX_DELIVERIES_METRIC).add(1, { consumer, result });
    });
  }

  seed(consumers: readonly string[]): void {
    quietly(() => {
      for (const consumer of [...consumers, UNKNOWN_CONSUMER]) {
        for (const result of DELIVERY_RESULTS) this.counter(OUTBOX_DELIVERIES_METRIC).add(0, { consumer, result });
      }
    });
  }

  handled(consumer: string, run: HandledDelivery): void {
    quietly(() => {
      const labels = { consumer };
      this.histogram(OUTBOX_METRICS.duration, 's', DELIVERY_SECONDS_BUCKETS).record(run.seconds, labels);
      this.histogram(OUTBOX_METRICS.lag, 's', DELIVERY_SECONDS_BUCKETS).record(run.lagSeconds, labels);
      this.histogram(OUTBOX_METRICS.attempts, '{attempt}', DELIVERY_ATTEMPTS_BUCKETS).record(run.attempts, labels);
    });
  }

  written(topic: string): void {
    quietly(() => {
      this.counter(OUTBOX_METRICS.written).add(1, { topic });
    });
  }

  requeued(count: number): void {
    quietly(() => {
      this.counter(OUTBOX_METRICS.requeued).add(count);
    });
  }

  private counter(name: string): Counter {
    let counter = this.counters.get(name);
    if (counter === undefined) {
      counter = metrics.getMeter(OUTBOX_METER_NAME).createCounter(name);
      this.counters.set(name, counter);
    }
    return counter;
  }

  private histogram(name: string, unit: string, buckets: readonly number[]): Histogram {
    let histogram = this.histograms.get(name);
    if (histogram === undefined) {
      const advice = { explicitBucketBoundaries: [...buckets] };
      histogram = metrics.getMeter(OUTBOX_METER_NAME).createHistogram(name, { unit, advice });
      this.histograms.set(name, histogram);
    }
    return histogram;
  }
}
