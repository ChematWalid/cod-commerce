import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { describe, expect, it } from 'vitest';
import { DistributionPlugin } from '../../distribution.plugin';
import { OtelDistributionSignals } from '../../infrastructure/metrics/otel-distribution-signals';

describe('DistributionPlugin', () => {
  it('imports the order-ops module whose timeline and gates it uses', () => {
    // Act
    const imports: unknown = Reflect.getMetadata('imports', DistributionPlugin);

    // Assert
    expect(imports).toContain(OrderOpsPlugin);
  });

  it('provides the signals once as a value, never for Nest to construct', () => {
    // Arrange: the built server emits `Function` for the meter factory parameter, which Nest cannot resolve; vitest
    // emits no parameter metadata, so only the provider's shape shows it.
    const providers = (Reflect.getMetadata('providers', DistributionPlugin) as unknown[] | undefined) ?? [];

    // Act
    const signals = providers.filter(
      (provider) =>
        provider === OtelDistributionSignals ||
        (typeof provider === 'object' &&
          provider !== null &&
          'provide' in provider &&
          provider.provide === OtelDistributionSignals),
    );

    // Assert
    expect(signals).toHaveLength(1);
    const [provider] = signals;
    expect(provider).toHaveProperty('useValue');
    expect((provider as { readonly useValue: unknown }).useValue).toBeInstanceOf(OtelDistributionSignals);
  });
});
