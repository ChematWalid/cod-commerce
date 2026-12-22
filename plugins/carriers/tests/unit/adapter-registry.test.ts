import type { CarrierField } from '@cod/shared';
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
    ['two member fields', [MEMBER, { ...MEMBER, key: 'second' }], 'more than one member field'],
  ])('refuses a form with %s', (_name, form, message) => {
    expect(() => {
      registry().register(new FakeCarrier({ form }));
    }).toThrow(message);
  });
});
