import type { DeliveryType } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { Destinations } from '../../infrastructure/destinations';
import { GeoPlaces } from '../../infrastructure/geo-places';
import { accountOf, apiWith, FakeYalidine, listed } from '../fixtures/fake-yalidine';
import { commune, COMMUNES, PLACES, PROVINCES, wilaya, WILAYAS, withPlaces } from '../fixtures/places';

function world() {
  const carrier = withPlaces(new FakeYalidine());
  const { api, signals } = apiWith();
  const destinations = new Destinations({ system: 'yalidine', api, places: PLACES, signals });
  const resolve = (wilayaCode: string, communeOns: number, deliveryType: DeliveryType = 'home') =>
    destinations.resolve(
      accountOf(),
      { recipient: { name: 'Synthetic', phoneE164: '', address: null, wilayaCode, communeOns }, deliveryType },
      carrier.call,
    );
  return { carrier, signals, destinations, resolve };
}

const NO_TOWN = { ok: false, reason: 'townUnavailable' };
const NO_PROVINCE = { ok: false, reason: 'provinceUnavailable' };

describe('Destinations.resolve', () => {
  it("answers the carrier's spelling, never ours", async () => {
    // Act
    const found = await world().resolve('06', 640);

    // Assert
    expect(found).toEqual({ ok: true, wilaya: 'Bejaia', commune: 'Ait-Rzine', stopdeskId: null });
  });

  it.each([
    ['is not there', []],
    ['is there twice', [commune(1, 6, 'Bejaia'), commune(2, 6, 'Béjaïa')]],
    ['is there under another wilaya only', [commune(1, 7, 'Bejaia')]],
  ])('refuses and reports a commune whose name %s', async (_name, rows) => {
    // Arrange
    const { carrier, signals, resolve } = world();
    carrier.on('GET /v1/communes/', listed(rows));

    // Act
    const found = await resolve('06', 601);

    // Assert
    expect(found).toEqual(NO_TOWN);
    expect(signals.seen).toEqual(['places place_unmatched']);
  });

  it('refuses a commune the carrier does not serve, which is no problem of ours', async () => {
    // Arrange
    const { carrier, signals, resolve } = world();
    carrier.on('GET /v1/communes/', listed([commune(1, 6, 'Bejaia', 0)]));

    // Act
    const found = await resolve('06', 601);

    // Assert
    expect(found).toEqual(NO_TOWN);
    expect(signals.seen).toEqual([]);
  });

  it('refuses a commune of ours that is not in its wilaya, and asks nothing', async () => {
    // Arrange
    const { carrier, resolve } = world();

    // Act
    const found = [await resolve('06', 1601), await resolve('99', 1601)];

    // Assert
    expect(found).toEqual([NO_TOWN, NO_TOWN]);
    expect(carrier.asked).toEqual([]);
  });

  it('finds a moved commune under its former wilaya, and under the new one once the carrier lists it', async () => {
    // Arrange
    const before = world();
    const after = world();
    after.carrier.on('GET /v1/wilayas/', listed([...WILAYAS, wilaya(68, 'Bou Saada')]));
    after.carrier.on('GET /v1/communes/', ({ url }) =>
      listed(url.searchParams.get('wilaya_id') === '68' ? [commune(6801, 68, 'Bou Saada')] : COMMUNES),
    );

    // Act
    const found = [await before.resolve('68', 2820), await after.resolve('68', 2820)];

    // Assert
    expect(found).toMatchObject([{ wilaya: 'MSila', commune: 'Bou Saada' }, { wilaya: 'Bou Saada' }]);
  });

  it.each([
    ['lists no wilaya', []],
    ['does not serve it', [wilaya(6, 'Bejaia', 0)]],
  ])('says the wilaya is unavailable when the carrier %s', async (_name, rows) => {
    // Arrange
    const { carrier, resolve } = world();
    carrier.on('GET /v1/wilayas/', listed(rows));

    // Act and assert
    expect(await resolve('06', 601)).toEqual(NO_PROVINCE);
  });

  it("sends a desk parcel to the lowest numbered centre of the buyer's commune, in the centre's spelling", async () => {
    // Act
    const found = await world().resolve('16', 1630, 'desk');

    // Assert
    expect(found).toEqual({ ok: true, wilaya: 'Alger', commune: 'Bab ezzouar', stopdeskId: 161 });
  });

  it("refuses a desk parcel for a commune without a centre, never using another commune's", async () => {
    // Act and assert
    expect(await world().resolve('16', 1601, 'desk')).toEqual(NO_TOWN);
  });

  it('asks for each list once', async () => {
    // Arrange
    const { carrier, resolve } = world();

    // Act
    await resolve('16', 1601);
    await resolve('16', 1630);

    // Assert
    expect(carrier.sent('GET')).toEqual(['/v1/wilayas/?page_size=1000', '/v1/communes/?wilaya_id=16&page_size=1000']);
  });
});

describe('Destinations.departureOf', () => {
  it.each([
    ['16', { id: 16, name: 'Alger' }],
    ['68', null],
  ])('finds the wilaya %s by its number, or says there is none', async (departureWilaya, expected) => {
    // Arrange
    const { carrier, destinations } = world();

    // Act
    const found = await destinations.departureOf(accountOf({ config: { departureWilaya } }), carrier.call);

    // Assert
    if (expected === null) expect(found).toBeNull();
    else expect(found).toMatchObject(expected);
  });
});

describe('GeoPlaces', () => {
  it('answers a wilaya with its communes, all of them, and undefined for an unknown code', async () => {
    // Arrange
    const [first] = PROVINCES;
    const places = new GeoPlaces({
      list: () => Promise.resolve(PROVINCES.map((province) => ({ ...province, towns: undefined }))),
      byCode: (code) => Promise.resolve(PROVINCES.find((province) => province.code === code) ?? (first as never)),
    });

    // Act and assert
    expect(await places.provinceOf('06')).toEqual(first);
    expect(await places.provinceOf('99')).toBeUndefined();
    expect(await places.all()).toEqual(PROVINCES);
  });
});
