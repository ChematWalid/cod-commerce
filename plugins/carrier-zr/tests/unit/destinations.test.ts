import { CarrierNoAnswerError, type DeliveryType } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { Destinations } from '../../infrastructure/destinations';
import { accountOf, apiWith, bodiesOf, FakeCarrierSite, guid, listed } from '../fixtures/fake-zr';
import { commune, PLACES, SEARCH_TERRITORIES, TERRITORIES, wilaya, withPlaces } from '../fixtures/places';

function world() {
  const carrier = withPlaces(new FakeCarrierSite());
  const { api, signals } = apiWith();
  const destinations = new Destinations({ system: 'zr-express', api, places: PLACES, signals });
  const resolve = (wilayaCode: string, communeOns: number, deliveryType: DeliveryType = 'home') =>
    destinations.resolve(
      accountOf(),
      { recipient: { name: 'Synthetic', phoneE164: '', address: null, wilayaCode, communeOns }, deliveryType },
      carrier.call,
    );
  return { carrier, signals, resolve };
}

const NO_TOWN = { ok: false, reason: 'townUnavailable' };
const NO_PROVINCE = { ok: false, reason: 'provinceUnavailable' };

describe('Destinations.resolve', () => {
  it("answers the carrier's ids, however it spells the names, and asks for its list once", async () => {
    // Arrange
    const { carrier, resolve } = world();

    // Act
    const found = [await resolve('06', 640), await resolve('68', 2820)];

    // Assert: Bou Saâda is still in M'Sila there
    expect(found).toEqual([
      { ok: true, wilayaId: guid(6), communeId: guid(640), hubId: null },
      { ok: true, wilayaId: guid(28), communeId: guid(2820), hubId: null },
    ]);
    expect(carrier.asked).toHaveLength(1);
  });

  it.each([
    ['is not there', []],
    ['is there twice', [commune(1, 6, 'Bejaia'), commune(2, 6, 'Béjaïa')]],
    ['is there under another wilaya only', [commune(1, 16, 'Bejaia')]],
  ])('refuses and reports a commune whose name %s', async (_name, rows) => {
    // Arrange
    const { carrier, signals, resolve } = world();
    carrier.on(SEARCH_TERRITORIES, listed([wilaya(6, 'Bejaia'), wilaya(16, 'Alger'), ...rows]));

    // Act and assert
    expect(await resolve('06', 601)).toEqual(NO_TOWN);
    expect(signals.seen).toEqual(['places place_unmatched']);
  });

  it('refuses a wilaya the carrier does not list, and a commune it does not deliver to', async () => {
    // Arrange
    const { carrier, signals, resolve } = world();
    const delivery = { hasHomeDelivery: false, hasPickupPoint: true };
    carrier.on(SEARCH_TERRITORIES, listed([wilaya(6, 'Bejaia'), commune(601, 6, 'Bejaia', { delivery })]));

    // Act and assert
    expect(await resolve('16', 1630)).toEqual(NO_PROVINCE);
    expect(await resolve('06', 601)).toEqual(NO_TOWN);
    expect(signals.seen).toEqual([]);
  });

  it("sends a desk parcel to a desk of the buyer's own commune, or nowhere", async () => {
    // Arrange
    const { resolve } = world();

    // Act and assert
    expect(await resolve('16', 1630, 'desk')).toMatchObject({ ok: true, hubId: guid(9001) });
    expect(await resolve('16', 1601, 'desk')).toEqual(NO_TOWN);
  });
});

describe('the list of places', () => {
  it('is read page by page', async () => {
    // Arrange
    const { carrier, resolve } = world();
    carrier.on(SEARCH_TERRITORIES, ({ body }) => {
      const isFirst = (body as { pageNumber: number }).pageNumber === 1;
      const items = isFirst ? TERRITORIES.slice(0, 4) : TERRITORIES.slice(4);
      return listed(items, { totalCount: TERRITORIES.length, hasNext: isFirst });
    });

    // Act and assert
    expect(await resolve('16', 1630)).toMatchObject({ ok: true });
    expect(bodiesOf(carrier, 'POST', '/v1/territories/search')).toHaveLength(2);
  });

  it.each([
    ['do not add up', { totalCount: TERRITORIES.length + 1 }, 1],
    ['never end', { hasNext: true }, 5],
  ])('is not believed when its pages %s', async (_name, over, requests) => {
    // Arrange
    const { carrier, signals, resolve } = world();
    carrier.on(SEARCH_TERRITORIES, listed(TERRITORIES, over));

    // Act and assert
    await expect(resolve('16', 1630)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(carrier.asked).toHaveLength(requests);
    expect(signals.seen).toEqual(['places answer_unreadable']);
  });

  it('is asked for again after one that did not add up, and then kept', async () => {
    // Arrange
    const { carrier, resolve } = world();
    carrier.on(SEARCH_TERRITORIES, listed(TERRITORIES, { totalCount: TERRITORIES.length + 1 }));
    await expect(resolve('16', 1630)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    carrier.on(SEARCH_TERRITORIES, listed(TERRITORIES));

    // Act and assert
    expect(await resolve('16', 1630)).toMatchObject({ ok: true });
    expect(await resolve('06', 601)).toMatchObject({ ok: true });
    expect(carrier.asked).toHaveLength(2);
  });
});
