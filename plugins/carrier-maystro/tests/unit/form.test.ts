import { validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { MAYSTRO_FORM } from '../../domain/form';
import { parseSystems, SYSTEMS } from '../../domain/systems';
import { STORE } from '../fixtures/fake-maystro';

describe('the connect form', () => {
  it('stores the token as a credential and the store id in the config', () => {
    // Act
    const checked = validateCarrierFields(MAYSTRO_FORM, { apiToken: 'token', storeId: STORE });

    // Assert
    expect(checked).toEqual({ ok: true, credentials: { apiToken: 'token' }, config: { storeId: STORE } });
  });

  it('asks for the token alone, and refuses a store id that is no UUID', () => {
    // Act
    const empty = validateCarrierFields(MAYSTRO_FORM, {});
    const bare = validateCarrierFields(MAYSTRO_FORM, { apiToken: 'token' });
    const wrong = validateCarrierFields(MAYSTRO_FORM, { apiToken: 'token', storeId: 'my-store' });

    // Assert
    expect(empty).toEqual({ ok: false, problems: [{ field: 'apiToken', problem: 'required' }] });
    expect(bare).toMatchObject({ ok: true });
    expect(wrong).toEqual({ ok: false, problems: [{ field: 'storeId', problem: 'format' }] });
  });
});

describe('the systems data', () => {
  it('lists Maystro alone, under its catalogue key', () => {
    expect(Object.keys(SYSTEMS)).toEqual(['maystro']);
  });

  it('holds the 10 kg the carrier says it takes at most', () => {
    expect(SYSTEMS['maystro']?.maxWeightGrams).toBe(10_000);
  });

  it.each(['baseUrl', 'ordersBaseUrl'])('refuses a %s that is not public https, since a token is sent there', (key) => {
    // Arrange
    const system = { ...SYSTEMS['maystro'], [key]: 'http://127.0.0.1/api' };

    // Act and assert
    expect(() => parseSystems({ maystro: system })).toThrow();
  });
});
