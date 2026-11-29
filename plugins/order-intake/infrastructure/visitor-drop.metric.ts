import { type Counter, metrics } from '@opentelemetry/api';
import { Injectable } from '@nestjs/common';
import { PLATFORM_METER_NAME } from '../domain/constants';
import type { VisitorDropMeter, VisitorDropReason } from '../domain/ports/visitor.port';
import { VISITOR_DROPPED_METRIC } from '../domain/visitor-constants';

/**
 * {@link VisitorDropMeter} as the OTel counter `visitor_events_dropped_total` on the platform meter, labelled `reason`
 * (#355, #356); a no-op until an SDK is registered, taken on first use as the quote-mismatch counter (D3418).
 */
@Injectable()
export class OtelVisitorDropMeter implements VisitorDropMeter {
  private counter: Counter | undefined;

  dropped(reason: VisitorDropReason, count: number): void {
    if (count === 0) return;
    this.counter ??= metrics.getMeter(PLATFORM_METER_NAME).createCounter(VISITOR_DROPPED_METRIC, {
      description: 'Page views written nowhere: Valkey above its shed ratio, or a store over the flush budget',
    });
    this.counter.add(count, { reason });
  }
}
