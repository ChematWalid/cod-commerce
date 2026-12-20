import { type Counter, metrics } from '@opentelemetry/api';
import type { DeliveryResult, OutboxDeliveryMeter } from '../application/ports';
import { OUTBOX_DELIVERIES_METRIC, OUTBOX_METER_NAME } from '../domain/constants';

/**
 * {@link OutboxDeliveryMeter} as the OTel counter `outbox_deliveries_total{consumer,result}` on the platform meter
 * (S7). `consumer` is a registered consumer name (kebab-case, bounded by the registry), never an id.
 */
export class OtelOutboxDeliveryMeter implements OutboxDeliveryMeter {
  private counter: Counter | undefined;

  delivered(consumer: string, result: DeliveryResult): void {
    this.counter ??= metrics
      .getMeter(OUTBOX_METER_NAME)
      .createCounter(OUTBOX_DELIVERIES_METRIC, { description: 'Outbox delivery ends by consumer and result' });
    this.counter.add(1, { consumer, result });
  }
}
