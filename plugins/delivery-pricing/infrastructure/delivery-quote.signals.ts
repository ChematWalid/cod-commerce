import { quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { DELIVERY_UNRESOLVED_METRIC, PLATFORM_METER_NAME } from '../domain/constants';
import {
  type DeliveryQuoteSignalsPort,
  UNRESOLVED_REASONS,
  type UnresolvedReason,
} from '../domain/ports/delivery-quote-signals.port';

/** {@link DeliveryQuoteSignalsPort} on the platform meter; every series starts at 0. */
@Injectable()
export class OtelDeliveryQuoteSignals implements DeliveryQuoteSignalsPort, OnApplicationBootstrap {
  private cached: Counter | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      for (const reason of UNRESOLVED_REASONS) this.counter().add(0, { reason });
    });
  }

  unresolved(reason: UnresolvedReason): void {
    quietly(() => {
      this.counter().add(1, { reason });
    });
  }

  private counter(): Counter {
    this.cached ??= metrics
      .getMeter(PLATFORM_METER_NAME)
      .createCounter(DELIVERY_UNRESOLVED_METRIC, { description: 'Delivery quotes left unresolved, by reason' });
    return this.cached;
  }
}
