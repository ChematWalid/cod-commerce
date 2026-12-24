import { validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { YALIDINE_FORM } from '../../domain/form';
import { parseSystems, SYSTEMS } from '../../domain/systems';

describe('the connect form', () => {
  it('stores the id and the token as credentials and the departure wilaya in the config', () => {
    // Act
    const checked = validateCarrierFields(YALIDINE_FORM, { apiId: 'id', apiToken: 'token', departureWilaya: '16' });

    // Assert
    expect(checked).toEqual({
      ok: true,
      credentials: { apiId: 'id', apiToken: 'token' },
      config: { departureWilaya: '16' },
    });
  });

  it('asks for all but the webhook secret, and refuses a wilaya that does not exist', () => {
    // Act
    const empty = validateCarrierFields(YALIDINE_FORM, {});
    const unknown = validateCarrierFields(YALIDINE_FORM, { apiId: 'id', apiToken: 'token', departureWilaya: '99' });

    // Assert
    expect(empty).toMatchObject({
      ok: false,
      problems: [{ field: 'apiId' }, { field: 'apiToken' }, { field: 'departureWilaya' }],
    });
    expect(unknown).toEqual({ ok: false, problems: [{ field: 'departureWilaya', problem: 'format' }] });
  });
});

describe('the systems data (D5406)', () => {
  it('lists only the system whose host more than one source gives', () => {
    // Act
    const keys = Object.keys(SYSTEMS);

    // Assert
    expect(keys).toEqual(['yalidine']);
  });

  it.each(['http://api.example.dz/v1', 'https://127.0.0.1/v1', 'https://user:pass@api.example.dz'])(
    'refuses %s as a base URL, since a token is sent there',
    (baseUrl) => {
      // Arrange
      const system = { ...SYSTEMS['yalidine'], baseUrl };

      // Act and assert
      expect(() => parseSystems({ yalidine: system })).toThrow();
    },
  );
});
