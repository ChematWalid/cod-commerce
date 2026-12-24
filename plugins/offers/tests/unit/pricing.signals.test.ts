import type { Quote } from '@cod/shared';
import { type MeterProvider, metrics } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import { OtelPricingSignals } from '../../infrastructure/pricing.signals';
import { aQuoteKeyRing } from '../support/quote-keys';

const added: { name: string; value: number; labels: unknown }[] = [];
const observed: { value: number; labels: unknown }[] = [];
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createCounter: (name: string) => ({
      add: (value: number, labels?: unknown) => added.push({ name, value, labels }),
    }),
    createObservableGauge: () => ({
      addCallback: (callback: (gauge: { observe: (value: number, labels: unknown) => void }) => void) => {
        callback({ observe: (value, labels) => observed.push({ value, labels }) });
      },
    }),
  }),
} as unknown as MeterProvider);

const quoteWith = (parts: Partial<Quote>): Quote =>
  ({ applied: [], skipped: [], rejectedCodes: [], ...parts }) as unknown as Quote;

const aQuote = quoteWith({
  applied: [{ offerId: '1', kind: 'quantity', amount: 100, code: 'A' }],
  skipped: [{ offerId: '2', reason: 'usage_limit' }],
  rejectedCodes: [{ code: 'B', reason: 'per_buyer_limit' }],
});

const signals = () => new OtelPricingSignals(aQuoteKeyRing(['k1', 'k2'], 'k2'));

describe('OtelPricingSignals', () => {
  it('seeds every series at 0 and reports the active key id', () => {
    // Act
    signals().onApplicationBootstrap();

    // Assert
    expect(added).toHaveLength(7);
    expect(added.every(({ value }) => value === 0)).toBe(true);
    expect(observed).toEqual([{ value: 1, labels: { kid: 'k2' } }]);
  });

  it('counts code results and limit hits of a buyer with history', () => {
    // Arrange
    added.length = 0;

    // Act
    signals().quoteStarted(true)(aQuote);

    // Assert
    expect(added.map(({ name, labels }) => [name, labels])).toEqual([
      ['offer_code_attempts_total', { result: 'applied' }],
      ['offer_code_attempts_total', { result: 'exhausted' }],
      ['offer_limit_hits_total', { limit: 'total' }],
      ['offer_limit_hits_total', { limit: 'per_buyer' }],
    ]);
  });

  it('does not read a per-buyer refusal without a buyer as a limit hit, and counts nothing on a fault', () => {
    // Arrange
    added.length = 0;

    // Act
    signals().quoteStarted(false)(aQuote);
    signals().quoteStarted(false)();

    // Assert
    expect(added.map(({ labels }) => labels)).toEqual([
      { result: 'applied' },
      { result: 'not_eligible' },
      { limit: 'total' },
    ]);
  });
});
