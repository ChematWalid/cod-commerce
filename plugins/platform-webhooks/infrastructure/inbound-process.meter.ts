import { quietly } from '@cod/shared';
import { type Counter, type Histogram, metrics } from '@opentelemetry/api';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InboundWebhookHandlerRegistry } from '../application/handler-registry';
import type { InboundProcessMeter } from '../application/ports';
import {
  PROCESS_RESULTS,
  PROCESSING_BUCKETS_SECONDS,
  type ProcessResult,
  WEBHOOK_METRICS,
  WEBHOOK_SPANS,
  WEBHOOKS_METER_NAME,
} from '../domain/constants';
import { inSpan } from './in-span';

const MS_PER_SECOND = 1000;

interface Instruments {
  readonly runs: Counter;
  readonly duration: Histogram;
}

function createInstruments(): Instruments {
  const meter = metrics.getMeter(WEBHOOKS_METER_NAME);
  return {
    runs: meter.createCounter(WEBHOOK_METRICS.processing, {
      description: 'Runs of stored webhooks by provider and result',
    }),
    duration: meter.createHistogram(WEBHOOK_METRICS.processingDuration, {
      description: 'From the receipt of a webhook to the end of its handling, retries included',
      unit: 's',
      advice: { explicitBucketBoundaries: PROCESSING_BUCKETS_SECONDS },
    }),
  };
}

/**
 * {@link InboundProcessMeter} on the platform meter (ADR 0015, issue 557). The span `webhook.process` is a child of the
 * queue's `job.run`, which carries the link to the `webhook.receive` that queued the job.
 */
@Injectable()
export class OtelInboundProcessMeter implements InboundProcessMeter, OnApplicationBootstrap {
  private instruments: Instruments | undefined;

  constructor(@Inject(InboundWebhookHandlerRegistry) private readonly registry: InboundWebhookHandlerRegistry) {}

  /** Starts every provider's result series at 0, so that an alert sees the first failure. */
  onApplicationBootstrap(): void {
    this.record(({ runs }) => {
      for (const provider of this.registry.providers()) {
        for (const result of PROCESS_RESULTS) runs.add(0, { provider, result });
      }
    });
  }

  processing<T>(provider: string, work: () => Promise<T>): Promise<T> {
    return inSpan(WEBHOOK_SPANS.process, { provider }, work);
  }

  /** Counts the run; only a webhook that was handled has a latency. */
  ended(provider: string, result: ProcessResult, sinceReceivedMs: number): void {
    this.record(({ runs, duration }) => {
      runs.add(1, { provider, result });
      if (result === 'processed' || result === 'ignored') {
        duration.record(Math.max(0, sinceReceivedMs) / MS_PER_SECOND, { provider });
      }
    });
  }

  private record(write: (on: Instruments) => void): void {
    quietly(() => {
      this.instruments ??= createInstruments();
      write(this.instruments);
    });
  }
}
