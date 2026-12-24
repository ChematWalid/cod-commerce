import type { DeliveryType } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { clientWith } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { PLACES } from '../../../carriers/tests/fixtures/adapter-kit/places';
import { Destinations } from '../../infrastructure/destinations';
import { MAYSTRO_LOGIN } from '../../infrastructure/maystro.providers';
import { accountOf, commune, COMMUNES, DESK_PRICE, siteWithPlaces, WILAYAS } from '../fixtures/fake-maystro';

function world() {
  const site = siteWithPlaces();
  const { api, signals } = clientWith({
    system: 'maystro',
    baseUrl: 'https://backend.example.dz/api',
    ...MAYSTRO_LOGIN,
  });
  const destinations = new Destinations({ system: 'maystro', api, places: PLACES, signals });
  const resolve = (wilayaCode: string, communeOns: number, deliveryType: DeliveryType = 'home') =>
    destinations.resolve(
      accountOf(),
      { recipient: { name: 'Synthetic', phoneE164: '', address: null, wilayaCode, communeOns }, deliveryType },
      site.call,
    );
  return { site, signals, resolve };
}

const NO_TOWN = { ok: false, reason: 'townUnavailable' };

describe('Destinations.resolve', () => {
  it("answers the carrier's numbers, and asks for each list once", async () => {
    // Arrange
    const { site, resolve } = world();

    // Act
    const found = [await resolve('16', 1630), await resolve('16', 1601)];

    // Assert
    expect(found).toEqual([
      { ok: true, wilaya: 16, commune: 31, communeName: 'Bab ezzouar' },
      { ok: true, wilaya: 16, commune: 29, communeName: 'Alger-Centre' },
    ]);
    expect(site.sent('GET')).toEqual(['/api/shared/wilayas/?country=1&language=fr', '/api/shared/communes/?wilaya=16']);
  });

  it.each([
    ['is not there', []],
    ['is there twice', [commune(1, 6, 'Bejaia'), commune(2, 6, 'Béjaïa')]],
    ['is there under another wilaya only', [commune(1, 7, 'Bejaia')]],
  ])('refuses and reports a commune whose name %s', async (_name, rows) => {
    // Arrange
    const { site, signals, resolve } = world();
    site.on(COMMUNES, { json: rows });

    // Act and assert
    expect(await resolve('06', 601)).toEqual(NO_TOWN);
    expect(signals.seen).toEqual(['places place_unmatched']);
  });

  it('refuses a commune of ours that is not in its wilaya, and asks nothing', async () => {
    // Arrange
    const { site, resolve } = world();

    // Act and assert
    expect([await resolve('06', 1601), await resolve('99', 1601)]).toEqual([NO_TOWN, NO_TOWN]);
    expect(site.asked).toEqual([]);
  });

  it('finds a moved commune under its former wilaya', async () => {
    // Arrange
    const { site, resolve } = world();
    site.on(COMMUNES, { json: [commune(77, 28, 'Bou Saada')] });

    // Act and assert
    expect(await resolve('68', 2820)).toMatchObject({ ok: true, wilaya: 28, commune: 77 });
  });

  it('says the wilaya is unavailable when the carrier does not list it', async () => {
    // Arrange
    const { site, resolve } = world();
    site.on(WILAYAS, { json: [[16, 'Alger']] });

    // Act and assert
    expect(await resolve('06', 601)).toEqual({ ok: false, reason: 'provinceUnavailable' });
  });

  it('takes a desk parcel only where the carrier has a price for one', async () => {
    // Arrange
    const { site, signals, resolve } = world();
    const served = await resolve('16', 1630, 'desk');
    site.on(DESK_PRICE, { status: 404, json: { detail: 'synthetic', status_code: 404 } });

    // Act
    const refused = await resolve('16', 1630, 'desk');

    // Assert
    expect([served.ok, refused]).toEqual([true, NO_TOWN]);
    expect(site.sent('GET').at(-1)).toBe('/api/stores/delivery_price/?commune=31&express=false&delivery_type=2');
    expect(signals.seen).toEqual([]);
  });
});
