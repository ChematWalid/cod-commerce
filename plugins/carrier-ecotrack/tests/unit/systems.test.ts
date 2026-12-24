import { describe, expect, it } from 'vitest';
import { originOf, parseSystems, SYSTEMS } from '../../domain/systems';

const GENERIC = { origin: null };

describe('the systems data (D5509)', () => {
  it('gives every company its own address but the generic one', () => {
    // Act
    const origins = Object.fromEntries(Object.entries(SYSTEMS).map(([key, { origin }]) => [key, origin]));

    // Assert
    expect(origins).toEqual({
      ecotrack: null,
      dhd: 'https://platform.dhd-dz.com',
      anderson: 'https://anderson.ecotrack.dz',
      tsl: 'https://tsl.ecotrack.dz',
      navex: 'https://navexdelivery.ecotrack.dz',
      '48hr': 'https://48hr.ecotrack.dz',
      packers: 'https://packers.ecotrack.dz',
    });
  });

  it.each([
    'http://carrier.example',
    'https://127.0.0.1',
    'https://carrier.example/api',
    'https://carrier.example:8443',
  ])('refuses %s as an origin, since a token is sent there', (origin) => {
    expect(() => parseSystems({ dhd: { ...SYSTEMS['dhd'], origin } })).toThrow();
  });
});

describe('originOf', () => {
  it("uses a company's own address whatever the account says", () => {
    // Act
    const origin = originOf({ origin: 'https://own.example' }, { baseUrl: 'https://other.example' });

    // Assert
    expect(origin).toBe('https://own.example');
  });

  it.each(['https://carrier.example', 'https://carrier.example/', 'https://CARRIER.example/api/v1?a=b:c@d#e'])(
    'keeps only the origin of %s',
    (baseUrl) => {
      expect(originOf(GENERIC, { baseUrl })).toBe('https://carrier.example');
    },
  );

  it.each([
    'http://carrier.example',
    'https://carrier.example:8443',
    'https://carrier.example:443/',
    'https://user@carrier.example',
    'https://user:pass@carrier.example',
    'https://carrier.example\\@other.example',
    String.raw`https:\\carrier.example`,
    'https:carrier.example',
    'https:///carrier.example',
    'https://localhost',
    'https://carrier',
    'https://printer.local',
    'https://api.internal/',
    'https://127.0.0.1',
    'https://2130706433',
    'https://0x7f.1',
    'https://[::1]',
    'https://１２７.0.0.1',
    'https://carrier.example%3A8443',
    ' https://carrier.example',
    'https://carrier.example\n',
    '',
  ])('refuses %j', (baseUrl) => {
    expect(originOf(GENERIC, { baseUrl })).toBeNull();
  });

  it('gives nothing for a generic account without an address', () => {
    expect(originOf(GENERIC, {})).toBeNull();
  });
});
