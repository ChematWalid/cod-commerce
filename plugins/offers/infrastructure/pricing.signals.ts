import { type CodeRejectReason, type Quote, quietly } from '@cod/shared';
import type { QuoteKeyRing } from '@cod/shared/quote-keys';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics, type Span, SpanStatusCode, trace } from '@opentelemetry/api';
import { QUOTE_KEY_RING } from '../application/tokens';
import {
  OFFER_CODE_ATTEMPTS_METRIC,
  OFFER_LIMIT_HITS_METRIC,
  PLATFORM_METER_NAME,
  QUOTE_SIGNING_KEY_METRIC,
} from '../domain/constants';
import {
  OFFER_CODE_RESULTS,
  OFFER_LIMITS,
  type OfferCodeResult,
  type OfferLimit,
  type PricingSignalsPort,
} from '../domain/ports/pricing-signals.port';

const CODE_RESULT: Readonly<Record<CodeRejectReason, OfferCodeResult>> = {
  not_found: 'invalid',
  inactive: 'invalid',
  ended: 'expired',
  code_limit: 'exhausted',
  usage_limit: 'exhausted',
  per_buyer_limit: 'exhausted',
  not_started: 'not_eligible',
  not_eligible: 'not_eligible',
  min_not_met: 'not_eligible',
  no_matching_items: 'not_eligible',
  not_combinable: 'not_eligible',
  duplicate: 'not_eligible',
};

const LIMIT_OF: Readonly<Record<string, OfferLimit>> = {
  code_limit: 'total',
  usage_limit: 'total',
  per_buyer_limit: 'per_buyer',
};

interface Instruments {
  readonly codes: Counter;
  readonly limits: Counter;
}

/**
 * {@link PricingSignalsPort} on the platform meter, plus the active quote key id (never key material), so an alert can
 * tell a rotation window. Every series starts at 0.
 */
@Injectable()
export class OtelPricingSignals implements PricingSignalsPort, OnApplicationBootstrap {
  private cached: Instruments | undefined;

  constructor(@Inject(QUOTE_KEY_RING) private readonly ring: QuoteKeyRing) {}

  onApplicationBootstrap(): void {
    quietly(() => {
      const { codes, limits } = this.instruments();
      for (const result of OFFER_CODE_RESULTS) codes.add(0, { result });
      for (const limit of OFFER_LIMITS) limits.add(0, { limit });
      metrics
        .getMeter(PLATFORM_METER_NAME)
        .createObservableGauge(QUOTE_SIGNING_KEY_METRIC, { description: '1 for the key id that signs quotes' })
        .addCallback((gauge) => {
          gauge.observe(1, { kid: this.ring.activeKid });
        });
    });
  }

  quoteStarted(knowsBuyer: boolean): (quote?: Quote) => void {
    let span: Span | undefined;
    quietly(() => {
      span = trace.getTracer(PLATFORM_METER_NAME).startSpan('pricing.quote');
    });
    return (quote) => {
      quietly(() => {
        if (quote === undefined) span?.setStatus({ code: SpanStatusCode.ERROR });
        else {
          span?.setAttribute('offers_applied', quote.applied.length);
          this.count(quote, knowsBuyer);
        }
        span?.end();
      });
    };
  }

  private count(quote: Quote, knowsBuyer: boolean): void {
    const { codes, limits } = this.instruments();
    for (const { code } of quote.applied) if (code !== undefined) codes.add(1, { result: 'applied' });
    for (const { reason } of quote.rejectedCodes) {
      // Without a buyer, `per_buyer_limit` only says that a phone is needed.
      const anonymous = reason === 'per_buyer_limit' && !knowsBuyer;
      codes.add(1, { result: anonymous ? 'not_eligible' : CODE_RESULT[reason] });
    }
    for (const { reason } of [...quote.skipped, ...quote.rejectedCodes]) {
      const limit = LIMIT_OF[reason];
      if (limit !== undefined && (limit === 'total' || knowsBuyer)) limits.add(1, { limit });
    }
  }

  private instruments(): Instruments {
    const meter = metrics.getMeter(PLATFORM_METER_NAME);
    this.cached ??= {
      codes: meter.createCounter(OFFER_CODE_ATTEMPTS_METRIC, { description: 'Promo codes priced, by result' }),
      limits: meter.createCounter(OFFER_LIMIT_HITS_METRIC, { description: 'Offers refused for a spent usage limit' }),
    };
    return this.cached;
  }
}
