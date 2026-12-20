import { type Counter, metrics } from '@opentelemetry/api';
import { Injectable } from '@nestjs/common';
import type { InboundReceiveMeter } from '../application/ports';
import { INBOUND_WEBHOOKS_METRIC, WEBHOOKS_METER_NAME } from '../domain/constants';
import { type GatewayOutcome, providerLabelOf } from '../domain/gateway-outcome';

/**
 * {@link InboundReceiveMeter} as the OTel counter `inbound_webhooks_total{provider,result}` on the platform meter
 * (ADR 0015, S6): `result` is the gateway outcome, `provider` a registered handler's name or `unknown`. A no-op until an
 * SDK is registered; the counter is taken on first use.
 */
@Injectable()
export class OtelInboundReceiveMeter implements InboundReceiveMeter {
  private counter: Counter | undefined;

  received(provider: string, outcome: GatewayOutcome): void {
    this.counter ??= metrics
      .getMeter(WEBHOOKS_METER_NAME)
      .createCounter(INBOUND_WEBHOOKS_METRIC, {
        description: 'Inbound webhook requests by provider and gateway outcome',
      });
    this.counter.add(1, { provider: providerLabelOf(provider, outcome), result: outcome });
  }
}
