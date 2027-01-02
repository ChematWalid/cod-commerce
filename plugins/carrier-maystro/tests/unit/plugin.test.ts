import type { CarrierApiOptions } from '@cod/plugin-carriers';
import type { CarrierAdapter } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DISPATCH_FAKES } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { CarrierMaystroPlugin } from '../../carrier-maystro.plugin';

/** A kit whose `api` works on the kit itself, as the real one does. */
class FakeKit {
  readonly hosts: unknown[] = [];

  api({ baseUrl }: Pick<CarrierApiOptions, 'baseUrl'>): object {
    this.hosts.push(baseUrl);
    return {};
  }
}

describe('CarrierMaystroPlugin', () => {
  it('registers one experimental adapter with a client per documented host', () => {
    // Arrange
    const registered: CarrierAdapter[] = [];
    const kit = new FakeKit();
    const registrar = { register: (adapter: CarrierAdapter) => void registered.push(adapter) };

    // Act
    new CarrierMaystroPlugin(registrar, kit as never).onModuleInit();

    // Assert
    expect(registered.map(({ system, experimental }) => [system, experimental])).toEqual([['maystro', true]]);
    expect(kit.hosts).toEqual(['https://backend.maystro-delivery.com/api', 'https://b.maystro-delivery.com/api']);
  });

  it('takes a system that no fake of the dispatch suites registers too, or those would not boot', () => {
    expect(Object.values(DISPATCH_FAKES)).not.toContain('maystro');
  });

  it('offers only what the documentation describes', () => {
    // Arrange
    const registered: CarrierAdapter[] = [];
    const registrar = { register: (adapter: CarrierAdapter) => void registered.push(adapter) };

    // Act
    new CarrierMaystroPlugin(registrar, new FakeKit() as never).onModuleInit();

    // Assert
    const [adapter] = registered;
    expect(adapter?.capabilities).toEqual({
      ...{ usesNetwork: true, ownLabel: true, undispatch: true, polling: true },
      ...{ idempotentReference: false, validation: false, manualStatus: false, webhook: false },
      ...{ prices: false, supportsExchange: false, lateCreateSeconds: 900, pollBatchSize: 10 },
      needsCarrierParcelId: true,
    });
    expect(['findParcel', 'validate', 'parseWebhook', 'syncPrices'].filter((name) => name in (adapter ?? {}))).toEqual(
      [],
    );
  });
});
