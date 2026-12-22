import { describe, expect, it } from 'vitest';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { CarrierCatalogueService } from '../../application/catalogue.service';
import { CARRIER_CATALOGUE, carrierSystemOf, parseCatalogue } from '../../domain/catalogue';
import { FAKE_FORM, FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';

const SYSTEM = { key: 'one', names: { ar: 'واحد', en: 'One' }, rateLimit: { capacity: 5, windowSeconds: 1 } };
const FAMILY = { key: 'family', names: { ar: 'عائلة', en: 'Family' }, systems: [SYSTEM] };

describe('the carrier catalogue (D5102)', () => {
  it('lists the 10 families, each system once, with Arabic and English names', () => {
    // Act
    const { families } = CARRIER_CATALOGUE;
    const systems = families.flatMap((family) => family.systems);

    // Assert
    expect(families.map((family) => family.key)).toEqual([
      'private-courier',
      'yalidine',
      'ecotrack',
      'zr-express',
      'noest',
      'maystro',
      'elogistia',
      'ecom-delivery',
      'zimou',
      'osen',
    ]);
    expect(new Set(systems.map((system) => system.key)).size).toBe(systems.length);
    for (const { names } of [...families, ...systems]) expect(names.ar).not.toBe('');
  });

  it('limits every system to 5 calls a second, except the private courier, which has no API', () => {
    // Act
    const limited = CARRIER_CATALOGUE.families
      .flatMap((family) => family.systems)
      .filter((system) => system.key !== 'private-courier');

    // Assert
    expect(carrierSystemOf('private-courier')?.rateLimit).toBeNull();
    for (const { rateLimit } of limited) expect(rateLimit).toEqual({ capacity: 5, windowSeconds: 1 });
  });

  it.each([
    ['a key it does not know', { families: [{ ...FAMILY, status: 'available' }] }],
    ['a system listed twice', { families: [{ ...FAMILY, systems: [SYSTEM, SYSTEM] }] }],
    [
      'a rate of zero',
      { families: [{ ...FAMILY, systems: [{ ...SYSTEM, rateLimit: { capacity: 0, windowSeconds: 1 } }] }] },
    ],
    ['a missing Arabic name', { families: [{ ...FAMILY, names: { en: 'Family' } }] }],
  ])('refuses data with %s', (_name, data) => {
    expect(() => parseCatalogue(data)).toThrow();
  });

  it('shows a system as available, with its form and capabilities, only once its adapter is registered', () => {
    // Arrange
    const registry = new CarrierAdapterRegistry(CARRIER_CATALOGUE);
    const adapter = new FakeCarrier();
    registry.register(adapter);

    // Act
    const systems = new CarrierCatalogueService(CARRIER_CATALOGUE, registry).view().families.flatMap((f) => f.systems);

    // Assert
    expect(systems.filter((system) => system.status === 'available')).toEqual([
      {
        key: FAKE_SYSTEM,
        names: carrierSystemOf(FAKE_SYSTEM)?.names,
        status: 'available',
        form: FAKE_FORM,
        capabilities: adapter.capabilities,
      },
    ]);
    expect(systems.find((system) => system.key === 'noest')).toEqual({
      key: 'noest',
      names: carrierSystemOf('noest')?.names,
      status: 'coming_soon',
    });
  });
});
