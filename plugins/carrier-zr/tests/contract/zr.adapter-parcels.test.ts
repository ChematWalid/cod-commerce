import {
  CarrierAuthError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  type ParcelRef,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { AT, FIND, ID, PARCEL, row, world, yes } from '../fixtures/adapter-world';
import { accountOf, bodiesOf, guid, listed, problem, type Reply } from '../fixtures/fake-zr';

const BY_NUMBER = { ...PARCEL, carrierParcelId: null };

const FAILURES: [string, Reply, new (...args: never[]) => Error][] = [
  ['401', { status: 401 }, CarrierAuthError],
  ['403', { status: 403 }, CarrierNoAnswerError],
  ['429', { status: 429 }, CarrierRateLimitedError],
  ['500', { status: 500 }, CarrierUnavailableError],
  ['silence', { error: new CarrierNoAnswerError() }, CarrierNoAnswerError],
  ['a page', { status: 400, text: '<html></html>' }, CarrierNoAnswerError],
];

describe('findParcel', () => {
  it('asks for our reference, and answers the parcel or null for a whole empty list', async () => {
    // Arrange
    const { adapter, carrier } = world();
    const find = () => adapter.findParcel(accountOf(), '9001', carrier.call);

    // Act and assert
    expect(await find()).toBeNull();
    carrier.on(FIND, listed([row()]));
    expect(await find()).toEqual(yes);
    carrier.on(FIND, listed([row({ state: { name: 'pret_a_expedier' } })]));
    expect(await find()).toEqual({ ...yes, awaitingValidation: false });
    expect(carrier.asked[0]?.body).toMatchObject({
      advancedFilter: { logic: 'and', filters: [{ field: 'externalId', operator: 'eq', value: '9001' }] },
    });
  });

  it.each<[string, Reply]>([
    ['another order', listed([row({ externalId: '90010' })])],
    ['a parcel without a reference', listed([row({ externalId: null })])],
    ['two parcels', listed([row(), row({ id: guid(2) })])],
    ['an empty page of a longer list', listed([], { totalCount: 1 })],
    ['a list that has more', listed([row()], { hasNext: true })],
  ])('throws on %s, and reports it', async (_name, reply) => {
    // Arrange
    const { adapter, carrier, signals } = world();
    carrier.on(FIND, reply);

    // Act and assert
    await expect(adapter.findParcel(accountOf(), '9001', carrier.call)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(signals.seen).toEqual(['find answer_unreadable']);
  });
});

describe('cancel', () => {
  it.each<[string, Reply, boolean]>([
    ['deleted', { status: 204 }, true],
    ['deleted, with a body', { json: { id: ID } }, true],
    ['gone already', problem(404, 'Parcels.NotFound'), true],
    ['the carrier keeps', problem(400), false],
  ])('answers for a parcel %s', async (_name, reply, expected) => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(`DELETE ${AT}`, reply);

    // Act and assert
    expect(await adapter.cancel(accountOf(), { ...PARCEL, isSameLogin: true }, carrier.call)).toBe(expected);
  });

  it('looks up the id of a parcel known by its number only', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on('GET /v1/parcels/zr-1', { json: row() }).on(`DELETE ${AT}`, { status: 204 });

    // Act and assert
    expect(await adapter.cancel(accountOf(), BY_NUMBER, carrier.call)).toBe(true);
    carrier.on('GET /v1/parcels/zr-1', { json: row({ trackingNumber: 'zr-2' }) });
    await expect(adapter.cancel(accountOf(), BY_NUMBER, carrier.call)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(carrier.sent('DELETE')).toEqual([AT]);
  });

  it.each<[string, Reply]>([
    ['an empty 404', { status: 404 }],
    ["a 404 of another code than the parcel's", problem(404, 'Route.NotFound')],
  ])('does not take %s for a cancelled parcel', async (_name, reply) => {
    // Arrange
    const { adapter, carrier, signals } = world();
    carrier.on(`DELETE ${AT}`, reply);

    // Act and assert
    await expect(adapter.cancel(accountOf(), PARCEL, carrier.call)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(signals.seen).toEqual(['cancel answer_unreadable']);
  });

  it('does not take a parcel unknown to another login for a cancelled one', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(`DELETE ${AT}`, problem(404, 'Parcels.NotFound'));
    const cancel = (over: object) => adapter.cancel(accountOf(), { ...PARCEL, ...over }, carrier.call);

    // Act and assert
    await expect(cancel({ isSameLogin: false })).rejects.toBeInstanceOf(CarrierNoAnswerError);
    await expect(cancel({})).rejects.toBeInstanceOf(CarrierNoAnswerError);
  });

  it.each(FAILURES)('throws on %s', async (_name, reply, expected) => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(`DELETE ${AT}`, reply);

    // Act and assert
    await expect(adapter.cancel(accountOf(), PARCEL, carrier.call)).rejects.toBeInstanceOf(expected);
  });
});

describe('getStatuses', () => {
  const AT_TIME = '2026-12-23T10:00:00.000Z';
  const now = (over: object = {}) => row({ state: { name: 'livre' }, lastStateUpdateAt: AT_TIME, ...over });

  it('asks for all parcels in one search, and answers where each is', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(FIND, listed([now()]));

    // Act
    const events = await adapter.getStatuses(
      accountOf(),
      [PARCEL, { ...PARCEL, trackingNumber: 'zr-2' }],
      carrier.call,
    );

    // Assert
    expect(events).toMatchObject([{ trackingNumber: 'zr-1', status: 'delivered', occurredAt: AT_TIME }]);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/search')).toEqual([
      {
        ...{ pageNumber: 1, pageSize: 2 },
        advancedFilter: {
          logic: 'or',
          filters: [
            { field: 'trackingNumber', operator: 'eq', value: 'zr-1' },
            { field: 'trackingNumber', operator: 'eq', value: 'zr-2' },
          ],
        },
      },
    ]);
  });

  it('asks nothing for no parcel', async () => {
    // Arrange
    const { adapter, carrier } = world();

    // Act and assert
    expect(await adapter.getStatuses(accountOf(), [], carrier.call)).toEqual([]);
    expect(carrier.asked).toEqual([]);
  });

  it('leaves out a row it did not ask for or cannot read, and reports it', async () => {
    // Arrange
    const { adapter, carrier, signals } = world();
    const parcels = [PARCEL, { ...PARCEL, trackingNumber: 'zr-2' }, { ...PARCEL, trackingNumber: 'zr-3' }];
    const undated = now({ trackingNumber: 'zr-2', lastStateUpdateAt: null });
    carrier.on(FIND, listed([now(), undated, now({ trackingNumber: 'zr-9' })]));

    // Act
    const events = await adapter.getStatuses(accountOf(), parcels, carrier.call);

    // Assert
    expect(events.map(({ trackingNumber }) => trackingNumber)).toEqual(['zr-1']);
    expect(signals.seen).toEqual(['statuses answer_unreadable']);
  });

  describe('a parcel the search does not list', () => {
    const OWN = { ...PARCEL, isSameLogin: true };
    const GONE = problem(404, 'Parcels.NotFound');
    const unlisted = (reply: Reply) => {
      const { adapter, carrier } = world();
      carrier.on(FIND, listed([])).on(`GET ${AT}`, reply);
      const asked = () => carrier.asked.filter(({ method }) => method === 'GET').map(({ url }) => url.pathname);
      return { read: (...parcels: ParcelRef[]) => adapter.getStatuses(accountOf(), parcels, carrier.call), asked };
    };

    it('is asked for alone, and is unknown when the carrier says that it has none', async () => {
      const { read, asked } = unlisted(GONE);

      expect(await read(OWN)).toMatchObject([{ trackingNumber: 'zr-1', status: null, rawStatus: '', isUnknown: true }]);
      expect(asked()).toEqual([AT]);
    });

    it('is asked for by its number when we have no id, two a call at most', async () => {
      const { read, asked } = unlisted(GONE);

      await read(
        ...['zr-1', 'zr-2', 'zr-3'].map((trackingNumber) => ({ ...OWN, trackingNumber, carrierParcelId: null })),
      );

      expect(asked()).toEqual(['/v1/parcels/zr-1', '/v1/parcels/zr-2']);
    });

    it.each([undefined, false])('is not asked for when isSameLogin is %s', async (isSameLogin) => {
      const { read, asked } = unlisted(GONE);

      expect(await read({ ...PARCEL, isSameLogin })).toEqual([]);
      expect(asked()).toEqual([]);
    });

    it.each<[string, Reply]>([
      ['the parcel', { json: row() }],
      ['a 404 of something in between', { status: 404, text: '<html></html>' }],
      ['a 404 of another title', problem(404, 'General.NotFound')],
      ['that title under another status', problem(400, 'Parcels.NotFound')],
      ...FAILURES.map(([name, reply]): [string, Reply] => [name, reply]),
    ])('is not unknown when the carrier answers %s', async (_name, reply) => {
      const { read, asked } = unlisted(reply);

      expect(await read(OWN)).toEqual([]);
      expect(asked()).toEqual([AT]);
    });
  });

  it.each(FAILURES)('throws on %s', async (_name, reply, expected) => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(FIND, reply);

    // Act and assert
    await expect(adapter.getStatuses(accountOf(), [PARCEL], carrier.call)).rejects.toBeInstanceOf(expected);
  });
});

describe('syncPrices', () => {
  const RATES = 'GET /v1/delivery-pricing/rates';

  it('answers the prices by our places, and reports what it could not use', async () => {
    // Arrange
    const { adapter, carrier, signals } = world();
    const price = (deliveryType: string, amount: number) => ({ deliveryType, price: amount });
    const rates = [
      { toTerritoryId: guid(16), deliveryPrices: [price('home', 400), price('pickup-point', 250)] },
      { toTerritoryId: guid(1630), deliveryPrices: [price('home', 0), { deliveryType: 'pickup-point' }] },
    ];
    carrier.on(RATES, { json: { rates } });

    // Act and assert
    expect(await adapter.syncPrices(accountOf(), carrier.call)).toEqual([
      { provinceCode: '16', codeOns: null, home: 400, desk: 250 },
    ]);
    expect(signals.seen).toEqual(['prices price_unreadable']);
  });

  it.each(FAILURES)('throws on %s', async (_name, reply, expected) => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(RATES, reply);

    // Act and assert
    await expect(adapter.syncPrices(accountOf(), carrier.call)).rejects.toBeInstanceOf(expected);
  });
});

describe('parseWebhook', () => {
  it('reads the events of the body, and reports one it cannot read', () => {
    // Arrange
    const { adapter, signals } = world();
    const occurredAt = '2026-12-23T10:00:00Z';
    const parse = (body: unknown) =>
      adapter.parseWebhook(undefined, { rawBody: Buffer.from(JSON.stringify(body)) }).map(({ status }) => status);

    // Act and assert
    expect(parse({ eventType: 'parcel.state.updated', occurredAt, data: row() })).toEqual(['awaiting-validation']);
    expect(signals.seen).toEqual([]);
    expect(parse({ eventType: 'parcel.state.updated', occurredAt, data: {} })).toEqual([]);
    expect(signals.seen).toEqual(['webhook answer_unreadable']);
  });
});
