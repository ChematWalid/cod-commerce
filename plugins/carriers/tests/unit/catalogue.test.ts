import { FLAG_KEYS } from '@cod/shared';
import { Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { CarrierCatalogueService } from '../../application/catalogue.service';
import { CARRIER_CATALOGUE, carrierSystemOf, parseCatalogue } from '../../domain/catalogue';
import { FlagExperimentalGate } from '../../infrastructure/flag-experimental-gate';
import { FAKE_FORM, FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';
import { SCOPE } from './accounts-world';

const SYSTEM = { key: 'one', names: { ar: 'واحد', en: 'One' }, rateLimit: { capacity: 5, windowSeconds: 1 } };
/** The systems as the business of `SCOPE` sees them, `adapter` registered and the flag `isOpen`. */
async function systemsWith(adapter: FakeCarrier, isOpen: boolean) {
  const registry = new CarrierAdapterRegistry(CARRIER_CATALOGUE);
  registry.register(adapter);
  const gate = { isOpen: () => Promise.resolve(isOpen) };
  const { families } = await new CarrierCatalogueService(CARRIER_CATALOGUE, registry, gate).view(SCOPE);
  return families.flatMap((family) => family.systems);
}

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

  it('limits every system to 5 calls a second, except the ones that also have a limit a minute, and the private courier, which has no API', () => {
    // Arrange: a dispatch at an Ecotrack system may take two requests, the create and its validation (P5.S5)
    const ecotrack = ['ecotrack', 'dhd', 'anderson', 'tsl', 'navex', '48hr', 'packers'];

    // Act
    const systems = CARRIER_CATALOGUE.families.flatMap((family) => family.systems);
    const limited = systems.filter(({ key }) => ![...ecotrack, 'yalidine', 'private-courier'].includes(key));

    // Assert
    expect(carrierSystemOf('private-courier')?.rateLimit).toBeNull();
    expect(carrierSystemOf('yalidine')?.rateLimit).toEqual({ capacity: 5, windowSeconds: 8 });
    for (const key of ecotrack) expect(carrierSystemOf(key)?.rateLimit).toEqual({ capacity: 5, windowSeconds: 16 });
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

  it('shows a system as available, with its form and capabilities, only once its adapter is registered', async () => {
    // Arrange
    const adapter = new FakeCarrier();

    // Act
    const systems = await systemsWith(adapter, false);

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

  it('shows an experimental system as coming soon until the flag is on', async () => {
    // Arrange
    const adapter = new FakeCarrier({ experimental: true });

    // Act
    const seen = await Promise.all([false, true].map((isOpen) => systemsWith(adapter, isOpen)));

    // Assert
    expect(seen.map((systems) => systems.find(({ key }) => key === FAKE_SYSTEM)?.status)).toEqual([
      'coming_soon',
      'available',
    ]);
  });
});

describe('FlagExperimentalGate', () => {
  it("asks for the scope's business", async () => {
    // Arrange
    const isEnabledFor = vi.fn(() => Promise.resolve(true));

    // Act
    const isOpen = await new FlagExperimentalGate({ isEnabledFor }).isOpen(SCOPE);

    // Assert
    expect(isOpen).toBe(true);
    expect(isEnabledFor).toHaveBeenCalledWith({ businessId: SCOPE.businessId }, FLAG_KEYS.experimentalCarriers);
  });

  it('treats an unreadable flag as off, and logs the error class only', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockReturnValue();
    const gate = new FlagExperimentalGate({ isEnabledFor: () => Promise.reject(new TypeError('secret-text')) });

    // Act
    const isOpen = await gate.isOpen(SCOPE);

    // Assert
    expect(isOpen).toBe(false);
    expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toEqual({
      event: 'carriers.experimental_flag.unreadable',
      errorClass: 'TypeError',
    });
    warn.mockRestore();
  });
});
