import { validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ZR_FORM } from '../../domain/form';
import { parseSystems, SYSTEMS } from '../../domain/systems';

describe('the connect form', () => {
  it('stores every value as a credential', () => {
    // Act
    const checked = validateCarrierFields(ZR_FORM, { tenantId: 'id', apiKey: 'key', webhookSecret: 'whsec_x' });

    // Assert
    expect(checked).toEqual({
      ok: true,
      credentials: { tenantId: 'id', apiKey: 'key', webhookSecret: 'whsec_x' },
      config: {},
    });
  });

  it('asks for all but the webhook secret, and shows only the id as text', () => {
    // Act
    const empty = validateCarrierFields(ZR_FORM, {});

    // Assert
    expect(empty).toMatchObject({ ok: false, problems: [{ field: 'tenantId' }, { field: 'apiKey' }] });
    expect(ZR_FORM.filter(({ kind }) => kind === 'secret').map(({ key }) => key)).toEqual(['apiKey', 'webhookSecret']);
  });
});

describe('the systems data', () => {
  const system = SYSTEMS['zr-express'];

  it.each(['http://api.example.dz/v1', 'https://127.0.0.1/v1', 'https://user:pass@api.example.dz'])(
    'refuses %s as a base URL, since a key is sent there',
    (baseUrl) => {
      expect(() => parseSystems({ 'zr-express': { ...system, baseUrl } })).toThrow();
    },
  );

  it('refuses two paces of one window, which would share one bucket', () => {
    expect(() => parseSystems({ 'zr-express': { ...system, createRates: system?.requestRates } })).toThrow();
  });
});
