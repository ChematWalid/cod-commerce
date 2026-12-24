import { quietly } from '@cod/shared';
import { type Counter, type Histogram, metrics } from '@opentelemetry/api';
import { Injectable } from '@nestjs/common';
import type { InboundReceiveMeter } from '../application/ports';
import {
  ACK_BUCKETS_SECONDS,
  INBOUND_WEBHOOKS_METRIC,
  WEBHOOK_METRICS,
  WEBHOOK_SPANS,
  WEBHOOKS_METER_NAME,
} from '../domain/constants';
import { type GatewayOutcome, providerLabelOf, type ReceiveResult } from '../domain/gateway-outcome';
import { inSpan } from './in-span';

const MS_PER_SECOND = 1000;

/**
 * {@link InboundReceiveMeter} as the OTel counter `inbound_webhooks_total{provider,result}` on the platform meter
 * (ADR 0015, S6): `result` is the gateway outcome, `provider` a registered handler's name or `unknown`. A no-op until an
 * SDK is registered; the counter is taken on first use, and a failing meter never reaches the sender. The span
 * `webhook.receive` and `inbound_webhook_ack_seconds{provider}` cover the `POST` (issue 557).
 */
@Injectable()
export class OtelInboundReceiveMeter implements InboundReceiveMeter {
  private counter: Counter | undefined;
  private ack: Histogram | undefined;

  /** Adds one to the counter under the vouched provider (or `unknown`) and the outcome. */
  received(provider: string, outcome: ReceiveResult): void {
    quietly(() => {
      this.counter ??= metrics.getMeter(WEBHOOKS_METER_NAME).createCounter(INBOUND_WEBHOOKS_METRIC, {
        description: 'Inbound webhook requests by provider and gateway outcome',
      });
      this.counter.add(1, { provider: providerLabelOf(provider, outcome), result: outcome });
    });
  }

  receiving(provider: string, work: () => Promise<GatewayOutcome>): Promise<GatewayOutcome> {
    const startedAt = Date.now();
    return inSpan(WEBHOOK_SPANS.receive, {}, async (span) => {
      try {
        const outcome = await work();
        this.received(provider, outcome);
        this.acknowledged(provider, outcome, startedAt);
        span.setAttributes({ provider: providerLabelOf(provider, outcome), result: outcome });
        return outcome;
      } catch (error: unknown) {
        this.received(provider, 'error');
        throw error;
      }
    });
  }

  /** Only a sender whose signature verified is timed, so a stranger's requests cannot move the latency or its alert. */
  private acknowledged(provider: string, outcome: GatewayOutcome, startedAt: number): void {
    if (outcome !== 'accepted' && outcome !== 'duplicate') return;
    quietly(() => {
      this.ack ??= metrics.getMeter(WEBHOOKS_METER_NAME).createHistogram(WEBHOOK_METRICS.ackDuration, {
        description: 'How long a verified webhook waited for its 200',
        unit: 's',
        advice: { explicitBucketBoundaries: ACK_BUCKETS_SECONDS },
      });
      this.ack.record((Date.now() - startedAt) / MS_PER_SECOND, { provider });
    });
  }
}
