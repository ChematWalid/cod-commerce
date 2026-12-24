import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { made, manyOf, parcelOf, rejected, type Reply, resultOf, ROUTES, world } from '../fixtures/ecotrack-world';
import { commune, COMMUNES_ROUTE, wilaya, WILAYAS_ROUTE } from '../fixtures/places';

const BAB_EZZOUAR = commune(16, 'Bab Ezzouar');

describe('the commune of a parcel', () => {
  it.each([
    ['unknown', [commune(16, 'Bab El Oued')]],
    ['listed twice', [BAB_EZZOUAR, commune(16, 'BAB-EZZOUAR')]],
    ['listed in another wilaya only', [commune(6, 'Bab Ezzouar')]],
  ])('is refused and reported when it is %s', async (_name, communes) => {
    // Arrange
    const { site, create, seen } = world();
    site.on(COMMUNES_ROUTE, { json: communes });

    // Act and assert
    expect(await create()).toEqual([rejected(null, 'townUnavailable')]);
    expect(seen).toEqual(['places place_unmatched']);
    expect(site.sent('POST')).toEqual([]);
  });

  it.each([
    ['is not served', 'home', { is_active: 0 }],
    ['has no desk for a desk parcel', 'desk', { has_stop_desk: 0 }],
  ] as const)('is refused without a report when it %s', async (_name, deliveryType, over) => {
    // Arrange
    const { site, create, seen } = world();
    site.on(COMMUNES_ROUTE, { json: [commune(16, 'Bab Ezzouar', over)] });

    // Act and assert
    expect(await create(parcelOf({ deliveryType }))).toEqual([rejected(null, 'townUnavailable')]);
    expect(seen).toEqual([]);
    expect(site.sent('POST')).toEqual([]);
  });

  it('is refused with its wilaya when the carrier does not list that', async () => {
    // Arrange
    const { site, create } = world();
    site.on(WILAYAS_ROUTE, { json: [wilaya(6, 'Bejaia')] });

    // Act and assert
    expect(await create()).toEqual([rejected(null, 'provinceUnavailable')]);
    expect(site.sent('POST')).toEqual([]);
  });

  it('is found in lists keyed by index, which are read once', async () => {
    // Arrange
    const { site, create, sentTo } = world();
    site.on(COMMUNES_ROUTE, { json: { '4': BAB_EZZOUAR } }).on(ROUTES.create, resultOf(made));

    // Act
    const kinds = [...(await create()), ...(await create())].map(({ kind }) => kind);

    // Assert
    expect(kinds).toEqual(['accepted', 'accepted']);
    expect([sentTo(WILAYAS_ROUTE), sentTo(COMMUNES_ROUTE)]).toEqual([
      ['/api/v1/get/wilayas'],
      ['/api/v1/get/communes?wilaya_id=16'],
    ]);
  });
});

describe.each([WILAYAS_ROUTE, COMMUNES_ROUTE])('when %s cannot be read', (route) => {
  it.each<[string, Reply]>([
    ['a 500', { status: 500 }],
    ['no answer', { error: new CarrierNoAnswerError() }],
  ])('sends nothing and says so on %s, so the parcel is tried again (issue 716)', async (_name, reply) => {
    // Arrange
    const { site, create } = world();
    site.on(route, reply);

    // Act and assert
    await expect(create()).rejects.toMatchObject({ code: 'carriers.unavailable', notSent: true });
    expect(site.sent('POST')).toEqual([]);
  });

  it.each<[string, Reply]>([
    ['an HTML page', { text: '<html></html>' }],
    ['an endless list', { json: Array(101).fill({ ...BAB_EZZOUAR, wilaya_name: 'Alger' }) }],
    ['an endless object', { json: manyOf(101, { ...BAB_EZZOUAR, wilaya_name: 'Alger' }) }],
    ['a fault of ours', { error: new TypeError('synthetic') }],
  ])('refuses the parcel on %s, and sends none', async (_name, reply) => {
    // Arrange
    const { site, create } = world();
    site.on(route, reply);

    // Act and assert
    expect(await create()).toEqual([rejected('places-unreadable')]);
    expect(site.sent('POST')).toEqual([]);
  });

  it.each<[string, Reply, Error]>([
    ['a 401', { status: 401 }, new CarrierAuthError()],
    ['a 200 that refuses the token', { json: { success: false, message: 'INVALID_TOKEN' } }, new CarrierAuthError()],
    [
      'a 403 that refuses the token',
      { status: 403, json: { success: false, message: 'TOKEN_NOT_ALLOWED' } },
      new CarrierAuthError(),
    ],
    ['a 429', { status: 429, headers: { 'retry-after': '9' } }, new CarrierRateLimitedError(9)],
  ])('stops the whole call on %s', async (_name, reply, expected) => {
    // Arrange
    const { site, create } = world();
    site.on(route, reply);

    // Act and assert
    await expect(create()).rejects.toStrictEqual(expected);
    expect(site.sent('POST')).toEqual([]);
  });
});
