import { type CarrierAdapter, type CarrierCapabilities, type CarrierField, PARCEL_ACTION_KINDS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { CARRIER_CATALOGUE } from '../../domain/catalogue';
import { FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';

const FIELD: CarrierField = {
  key: 'token',
  label: { ar: 'رمز', en: 'Token' },
  group: 'credential',
  kind: 'secret',
  required: true,
  maxLength: 100,
};
const MEMBER: CarrierField = { ...FIELD, key: 'courier', group: 'config', kind: 'member' };

const registry = (): CarrierAdapterRegistry => new CarrierAdapterRegistry(CARRIER_CATALOGUE);

describe('CarrierAdapterRegistry (D5101)', () => {
  it('finds a registered adapter by its system, and none for another', () => {
    // Arrange
    const adapters = registry();
    const adapter = new FakeCarrier();

    // Act
    adapters.register(adapter);

    // Assert
    expect(adapters.find(FAKE_SYSTEM)).toBe(adapter);
    expect(adapters.find('noest')).toBeUndefined();
  });

  it('names the systems that poll', () => {
    // Arrange
    const adapters = registry();
    adapters.register(new FakeCarrier());

    // Act and assert
    expect(adapters.pollingSystems()).toEqual([FAKE_SYSTEM]);
  });

  it('refuses a system registered twice', () => {
    // Arrange
    const adapters = registry();
    adapters.register(new FakeCarrier());

    // Act and assert
    expect(() => {
      adapters.register(new FakeCarrier());
    }).toThrow(`"${FAKE_SYSTEM}" is already registered`);
  });

  it('refuses a system the catalogue does not list', () => {
    // Arrange
    const adapter = Object.assign(new FakeCarrier(), { system: 'unlisted' });

    // Act and assert
    expect(() => {
      registry().register(adapter);
    }).toThrow('"unlisted" is not in the catalogue');
  });

  it.each<[string, CarrierField[], string]>([
    ['a secret kept in the plain config', [{ ...FIELD, group: 'config' }], 'secret field "token" is not a credential'],
    ['one field key twice', [FIELD, FIELD], 'field "token" is declared twice'],
    ['a key with a dot', [{ ...FIELD, key: 'api.token' }], 'field key "api.token"'],
    ['a key over 40 characters', [{ ...FIELD, key: 'a'.repeat(41) }], 'field key'],
    ['a member kept as a credential', [{ ...MEMBER, group: 'credential' }], 'member field "courier"'],
    ['a value longer than a request may carry', [{ ...FIELD, maxLength: 501 }], 'field "token" allows more than 500'],
    ['a pattern that does not compile', [{ ...FIELD, pattern: '[a-' }], 'the pattern of field "token"'],
    [
      'more fields than a request may carry',
      Array.from({ length: 21 }, (_, index) => ({ ...FIELD, key: `field${String(index)}` })),
      'the form has more than 20 fields',
    ],
    ['two member fields', [MEMBER, { ...MEMBER, key: 'second' }], 'more than one member field'],
  ])('refuses a form with %s', (_name, form, message) => {
    expect(() => {
      registry().register(new FakeCarrier({ form }));
    }).toThrow(message);
  });

  it.each([undefined, 0, 0.5])('refuses a carrier that bills volume at %s cm³ per kilogram', (divisor) => {
    // Arrange
    const capabilities = { volumetric: true, ...(divisor === undefined ? {} : { volumetricCm3PerKg: divisor }) };

    // Act and assert
    expect(() => {
      registry().register(new FakeCarrier({ capabilities }));
    }).toThrow('gives no whole cm³ per kilogram');
  });

  it.each<[keyof CarrierCapabilities, keyof CarrierAdapter]>([
    ['polling', 'getStatuses'],
    ['webhook', 'parseWebhook'],
    ['validation', 'validate'],
    ['ownLabel', 'getLabels'],
    ['prices', 'syncPrices'],
    ['undispatch', 'cancel'],
    ['notFoundIsProof', 'findParcel'],
  ])('refuses the capability %s without its method %s', (capability, method) => {
    // Arrange: no other capability, so only this one can be at fault
    const none = { polling: false, webhook: false };
    const adapter = Object.assign(new FakeCarrier({ capabilities: { ...none, [capability]: true } }), {
      [method]: undefined,
    });

    // Act and assert
    expect(() => {
      registry().register(adapter);
    }).toThrow(`"${FAKE_SYSTEM}" says ${capability} but has no ${method}`);
  });

  it('takes a carrier without an API that can undispatch with nothing to call', () => {
    // Arrange
    const offline = { usesNetwork: false, undispatch: true };
    const adapters = registry();

    // Act
    adapters.register(new FakeCarrier({ capabilities: offline }));

    // Assert
    expect(adapters.find(FAKE_SYSTEM)?.capabilities).toMatchObject(offline);
  });

  it('refuses a carrier that calls an API but has no rate limit in the catalogue', () => {
    // Arrange
    const adapter = Object.assign(new FakeCarrier(), { system: 'private-courier' });

    // Act and assert
    expect(() => {
      registry().register(adapter);
    }).toThrow('"private-courier" calls an API but has no rate limit');
  });

  it('puts in one job what one call of the adapter takes, and a cancel always alone', () => {
    // Arrange
    const adapters = registry();
    adapters.register(new FakeCarrier({ capabilities: { pollBatchSize: 15, validateBatchSize: 1 } }));

    // Act
    const sizes = PARCEL_ACTION_KINDS.map((kind) => [kind, adapters.actionBatchOf(kind, FAKE_SYSTEM)]);

    // Assert
    expect(Object.fromEntries(sizes)).toEqual({ undispatch: 1, validate: 1, refresh: 15 });
    expect(adapters.actionBatchOf('refresh', 'zimou')).toBe(Infinity);
  });
});
