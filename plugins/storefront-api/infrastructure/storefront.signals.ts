import { quietly } from '@cod/plugin-platform-jobs';
import { STOREFRONT_CLIENT_EVENTS, type StorefrontClientEvent } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { CART_QUOTES_METRIC, CDN_PURGES_METRIC, CLIENT_ISSUES_METRIC, PLATFORM_METER_NAME } from '../domain/constants';
import {
  CART_QUOTE_OUTCOMES,
  type CartQuoteOutcome,
  type StorefrontSignalsPort,
} from '../domain/ports/storefront-signals.port';

interface Instruments {
  readonly issues: Counter;
  readonly purges: Counter;
  readonly quotes: Counter;
}

/** {@link StorefrontSignalsPort} on the platform meter; every series starts at 0 so the first failure shows. */
@Injectable()
export class OtelStorefrontSignals implements StorefrontSignalsPort, OnApplicationBootstrap {
  private counters: Instruments | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      for (const event of STOREFRONT_CLIENT_EVENTS) this.instruments().issues.add(0, { event });
      for (const result of ['ok', 'failed']) this.instruments().purges.add(0, { result });
      for (const outcome of CART_QUOTE_OUTCOMES) this.instruments().quotes.add(0, { outcome });
    });
  }

  clientIssue(event: StorefrontClientEvent): void {
    quietly(() => {
      this.instruments().issues.add(1, { event });
    });
  }

  cdnPurge(result: 'ok' | 'failed'): void {
    quietly(() => {
      this.instruments().purges.add(1, { result });
    });
  }

  cartQuote(outcome: CartQuoteOutcome): void {
    quietly(() => {
      this.instruments().quotes.add(1, { outcome });
    });
  }

  private instruments(): Instruments {
    const meter = metrics.getMeter(PLATFORM_METER_NAME);
    this.counters ??= {
      issues: meter.createCounter(CLIENT_ISSUES_METRIC, { description: 'Failures buyers’ browsers reported' }),
      purges: meter.createCounter(CDN_PURGES_METRIC, { description: 'CDN purge requests by result' }),
      quotes: meter.createCounter(CART_QUOTES_METRIC, { description: 'Public cart quotes by outcome' }),
    };
    return this.counters;
  }
}
