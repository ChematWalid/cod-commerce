import { validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { formOf } from '../../domain/form';

const GENERIC = formOf({ origin: null });
const BRAND = formOf({ origin: 'https://carrier.example' });

describe('the connect form', () => {
  it('asks a brand for the token only', () => {
    // Act
    const checked = validateCarrierFields(BRAND, { apiToken: 'token' });
    const withAddress = validateCarrierFields(BRAND, { apiToken: 'token', baseUrl: 'https://other.example' });

    // Assert
    expect(checked).toEqual({ ok: true, credentials: { apiToken: 'token' }, config: {} });
    expect(withAddress).toEqual({ ok: false, problems: [{ field: 'baseUrl', problem: 'unknown' }] });
  });

  it('asks the generic system for the address and the token, and stores the address in the config', () => {
    // Act
    const empty = validateCarrierFields(GENERIC, {});
    const checked = validateCarrierFields(GENERIC, { apiToken: 'token', baseUrl: 'https://carrier.example/login' });

    // Assert
    expect(empty).toMatchObject({ ok: false, problems: [{ field: 'baseUrl' }, { field: 'apiToken' }] });
    expect(checked).toEqual({
      ok: true,
      credentials: { apiToken: 'token' },
      config: { baseUrl: 'https://carrier.example/login' },
    });
  });

  it.each(['http://carrier.example', 'https://carrier.example:8443', 'https://me@carrier.example', 'https://10.0.0.1'])(
    'refuses %s as an address',
    (baseUrl) => {
      // Act
      const checked = validateCarrierFields(GENERIC, { apiToken: 'token', baseUrl });

      // Assert
      expect(checked).toEqual({ ok: false, problems: [{ field: 'baseUrl', problem: 'format' }] });
    },
  );
});
