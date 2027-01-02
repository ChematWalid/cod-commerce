import { type Quote, toBusinessId, toStoreId } from '@cod/shared';
import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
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
    expect(added).toHaveLength(14);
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

  const scope = { businessId: toBusinessId('9'), storeId: toStoreId('5') };

  it('writes one line for a cart however many packs it refuses, naming the first different ones', () => {
    const lines: string[] = [];
    const log = vi.spyOn(Logger, 'info').mockImplementation((line) => void lines.push(line));
    const refusedOf = (variantId: string) => ({ variantId, outcome: 'pack_changed' as const });
    const many = Array.from({ length: 48 }, (_, index) => refusedOf(String(index + 1)));

    signals().packLinesPriced(scope, [refusedOf('1'), refusedOf('1'), ...many]);
    signals().packLinesPriced(scope, [{ variantId: '1', outcome: 'ok' }]);
    log.mockRestore();

    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      {
        event: 'pack.refused',
        businessId: '9',
        storeId: '5',
        refused: 50,
        lines: ['1', '2', '3', '4', '5'].map((variantId) => ({ variantId, reason: 'pack_changed' })),
      },
    ]);
  });

  it('counts each pack line by its outcome and logs a refused one with ids only', () => {
    added.length = 0;
    const lines: unknown[] = [];
    const log = vi.spyOn(Logger, 'info').mockImplementation((line) => lines.push(JSON.parse(line)));

    signals().packLinesPriced(scope, [
      { variantId: '90', outcome: 'ok' },
      { variantId: '91', outcome: 'pack_changed' },
    ]);
    log.mockRestore();

    expect(added).toEqual([
      { name: 'pack_lines_priced_total', value: 1, labels: { outcome: 'ok' } },
      { name: 'pack_lines_priced_total', value: 1, labels: { outcome: 'pack_changed' } },
    ]);
    expect(lines).toEqual([
      {
        event: 'pack.refused',
        businessId: '9',
        storeId: '5',
        refused: 1,
        lines: [{ variantId: '91', reason: 'pack_changed' }],
      },
    ]);
  });
});
