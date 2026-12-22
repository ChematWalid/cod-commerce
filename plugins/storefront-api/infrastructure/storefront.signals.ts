import { quietly } from '@cod/plugin-platform-jobs';
import { STOREFRONT_CLIENT_EVENTS, type StorefrontClientEvent } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { CDN_PURGES_METRIC, CLIENT_ISSUES_METRIC, PLATFORM_METER_NAME } from '../domain/constants';
import type { StorefrontSignalsPort } from '../domain/ports/storefront-signals.port';

/** {@link StorefrontSignalsPort} on the platform meter; every series starts at 0 so the first failure shows. */
@Injectable()
export class OtelStorefrontSignals implements StorefrontSignalsPort, OnApplicationBootstrap {
  private counters: { readonly issues: Counter; readonly purges: Counter } | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      for (const event of STOREFRONT_CLIENT_EVENTS) this.instruments().issues.add(0, { event });
      for (const result of ['ok', 'failed']) this.instruments().purges.add(0, { result });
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

  private instruments(): { readonly issues: Counter; readonly purges: Counter } {
    const meter = metrics.getMeter(PLATFORM_METER_NAME);
    this.counters ??= {
      issues: meter.createCounter(CLIENT_ISSUES_METRIC, { description: 'Failures buyers’ browsers reported' }),
      purges: meter.createCounter(CDN_PURGES_METRIC, { description: 'CDN purge requests by result' }),
    };
    return this.counters;
  }
}
