import { type Counter, metrics } from '@opentelemetry/api';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { PLATFORM_METER_NAME, QUOTE_MISMATCH_METRIC } from '../domain/constants';
import type { MismatchMeter } from '../domain/ports/intake-effects.port';

/**
 * {@link MismatchMeter} as the OTel counter `pricing_quote_mismatch_total` on the platform meter (D3418): a no-op
 * until an SDK is registered (P3.S5a ADR 0015). The counter is taken on first use, so a provider registered after boot
 * still counts.
 */
@Injectable()
export class OtelQuoteMismatchMeter implements MismatchMeter, OnApplicationBootstrap {
  private counter: Counter | undefined;

  increment(): void {
    this.counterOf().add(1);
  }

  /** Starts the series at 0, so the first honoured drift has an `increase()` for a rate or an alert. */
  onApplicationBootstrap(): void {
    this.counterOf().add(0);
  }

  private counterOf(): Counter {
    this.counter ??= metrics.getMeter(PLATFORM_METER_NAME).createCounter(QUOTE_MISMATCH_METRIC, {
      description: 'Honoured intakes whose history recompute differs from the quote token total',
    });
    return this.counter;
  }
}
