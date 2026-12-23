import { quietly } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { Injectable } from '@nestjs/common';
import type { InboundReceiveMeter } from '../application/ports';
import { INBOUND_WEBHOOKS_METRIC, WEBHOOKS_METER_NAME } from '../domain/constants';
import { providerLabelOf, type ReceiveResult } from '../domain/gateway-outcome';

/**
 * {@link InboundReceiveMeter} as the OTel counter `inbound_webhooks_total{provider,result}` on the platform meter
 * (ADR 0015, S6): `result` is the gateway outcome, `provider` a registered handler's name or `unknown`. A no-op until an
 * SDK is registered; the counter is taken on first use, and a failing meter never reaches the sender.
 */
@Injectable()
export class OtelInboundReceiveMeter implements InboundReceiveMeter {
  private counter: Counter | undefined;

  /** Adds one to the counter under the vouched provider (or `unknown`) and the outcome. */
  received(provider: string, outcome: ReceiveResult): void {
    quietly(() => {
      this.counter ??= metrics.getMeter(WEBHOOKS_METER_NAME).createCounter(INBOUND_WEBHOOKS_METRIC, {
        description: 'Inbound webhook requests by provider and gateway outcome',
      });
      this.counter.add(1, { provider: providerLabelOf(provider, outcome), result: outcome });
    });
  }
}
