import { type MeterProvider, metrics } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import { ShippingQuoteService } from '../../application/shipping-quote.service';
import type { FeeGroupPorts } from '../../application/fee-group-ports';
import type { ProductWeightsPort } from '../../domain/ports/product-weights.port';
import { OtelDeliveryQuoteSignals } from '../../infrastructure/delivery-quote.signals';

const added: { value: number; labels: unknown }[] = [];
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createCounter: () => ({ add: (value: number, labels: unknown) => added.push({ value, labels }) }),
  }),
} as unknown as MeterProvider);

describe('delivery_quote_unresolved_total (#552)', () => {
  it('seeds every reason at 0', () => {
    // Act
    new OtelDeliveryQuoteSignals().onApplicationBootstrap();

    // Assert
    expect(added).toHaveLength(6);
    expect(added.every(({ value }) => value === 0)).toBe(true);
  });

  it('counts a store without a default fee group by its reason', async () => {
    // Arrange
    added.length = 0;
    const ports = { storeDefaults: { defaultGroupOf: () => Promise.resolve(null) } } as unknown as FeeGroupPorts;
    const carriers = { volumetricRuleOf: () => Promise.resolve(null) };
    const signals = new OtelDeliveryQuoteSignals();
    const service = new ShippingQuoteService(ports, {} as ProductWeightsPort, carriers, signals);

    // Act
    const quote = await service.quote(
      {} as Parameters<typeof service.quote>[0],
      { businessId: '1', storeId: '2' } as Parameters<typeof service.quote>[1],
      { provinceCode: '16', stopdesk: false, items: [{ productId: '1', quantity: 1 }] },
    );

    // Assert
    expect(quote.resolved).toBe(false);
    expect(added).toEqual([{ value: 1, labels: { reason: 'no_default_group' } }]);
  });
});
