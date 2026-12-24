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
    // Arrange
    const dataOf = (dhd: string) => ({
      requestRates: [{ capacity: 1, windowSeconds: 1 }],
      utcOffset: '+01:00',
      origins: { dhd },
    });

    // Act and assert
    expect(parseSystems(dataOf('https://carrier.example'))).toHaveProperty('dhd.origin', 'https://carrier.example');
    expect(() => parseSystems(dataOf(origin))).toThrow();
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

  it('gives nothing for a generic account without an address', () => {
    expect(originOf(GENERIC, {})).toBeNull();
  });
});
