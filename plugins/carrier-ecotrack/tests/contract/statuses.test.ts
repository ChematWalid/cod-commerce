import { CarrierNoAnswerError, type ParcelRef } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  accountOf,
  type Asked,
  fieldsRefused,
  NOW,
  OWN_PARCEL,
  PARCEL,
  type Reply,
  ROUTES,
  statusesOf,
  world,
} from '../fixtures/ecotrack-world';

const ASKED_AT = new Date(NOW).toISOString();
const IN_HUB = { status: 'en_hub', activity: [] };

const parcelsOf = (count: number, over: Partial<ParcelRef> = {}): ParcelRef[] =>
  Array.from({ length: count }, (_, index) => ({ ...PARCEL, trackingNumber: `T${String(index)}`, ...over }));
const numbersOf = ({ url }: Pick<Asked, 'url'>): string[] => (url.searchParams.get('trackings') ?? '').split(',');
const tellAll = (asked: Asked): Reply =>
  statusesOf(Object.fromEntries(numbersOf(asked).map((number) => [number, IN_HUB])));

function reading(statuses: Reply | ((asked: Asked) => Reply), info: Reply = { status: 404 }) {
  const { site, adapter, seen, sentTo } = world();
  site.on(ROUTES.statuses, statuses).on(ROUTES.info, info);
  const read = (parcels: readonly ParcelRef[]) => adapter.getStatuses(accountOf(), parcels, site.call);
  const batches = (): number[] =>
    site.asked.filter(({ url }) => url.searchParams.has('trackings')).map((asked) => numbersOf(asked).length);
  return { read, batches, seen, sentTo };
}

describe('getStatuses', () => {
  it('asks for a hundred parcels a request', async () => {
    // Arrange
    const { read, batches } = reading(tellAll);

    // Act
    const events = await read(parcelsOf(150));

    // Assert
    expect(batches()).toEqual([100, 50]);
    expect(events).toHaveLength(150);
    expect(events.every(({ isCurrent }) => isCurrent === true)).toBe(true);
  });

  it('tells the present status as of the question, then the remarks as notes', async () => {
    // Arrange
    const remark = { reason: 'Client absent', details: 'Rappeler', driver: 'Nom Synthetique' };
    const { read } = reading(
      statusesOf({
        ECO1: {
          status: 'en_livraison',
          driver_phone: '0555000009',
          activity: [{ ...remark, date: '2025-01-02', time: '10:00' }],
        },
      }),
    );

    // Act
    const events = await read([PARCEL]);

    // Assert
    expect(events).toMatchObject([
      {
        trackingNumber: 'ECO1',
        status: 'out-for-delivery',
        rawStatus: 'en livraison',
        occurredAt: ASKED_AT,
        isCurrent: true,
        driverPhone: '0555000009',
      },
      { status: null, rawStatus: '', note: 'Client absent: Rappeler', occurredAt: '2025-01-02T09:00:00.000Z' },
    ]);
    expect(events[1]).not.toHaveProperty('isCurrent');
    expect(JSON.stringify(events)).not.toContain('Nom Synthetique');
  });

  it('drops the parcels nobody asked for', async () => {
    // Arrange
    const { read } = reading(statusesOf({ ECO1: IN_HUB, FOREIGN: IN_HUB }));

    // Act and assert
    expect((await read([PARCEL])).map(({ trackingNumber }) => trackingNumber)).toEqual(['ECO1']);
  });

  it('reports a parcel it cannot read, and reads the others', async () => {
    // Arrange
    const { read, seen } = reading(statusesOf({ T0: { status: 5 }, T1: IN_HUB }));

    // Act and assert
    expect((await read(parcelsOf(2))).map(({ trackingNumber }) => trackingNumber)).toEqual(['T1']);
    expect(seen).toEqual(['statuses answer_unreadable']);
  });

  it('makes one safe line of a status with control and bidi characters', async () => {
    // Arrange
    const { read } = reading(statusesOf({ ECO1: { status: '\u202Een_livraison\n\u0000fin', activity: [] } }));

    // Act and assert
    expect(await read([PARCEL])).toMatchObject([{ status: null, rawStatus: 'en livraison fin' }]);
  });

  it('finds no status under the names every object has', async () => {
    // Arrange
    const { read } = reading({ text: '{"data":{"__proto__":{"status":"en_hub","activity":[]}}}' });
    const inherited = ['constructor', 'toString', 'status'].map((trackingNumber) => ({ ...PARCEL, trackingNumber }));

    // Act and assert
    expect(await read(inherited)).toEqual([]);
  });

  it('asks nothing for no parcel', async () => {
    // Arrange
    const { read, batches } = reading(tellAll);

    // Act and assert
    expect(await read([])).toEqual([]);
    expect(batches()).toEqual([]);
  });
});

describe('a batch the carrier refuses', () => {
  it('is asked for again in halves, so one bad number does not hide the others', async () => {
    // Arrange
    const { read, batches } = reading((asked) =>
      numbersOf(asked).includes('T2') ? fieldsRefused('trackings') : tellAll(asked),
    );

    // Act
    const events = await read(parcelsOf(4));

    // Assert
    expect(events.map(({ trackingNumber }) => trackingNumber)).toEqual(['T0', 'T1', 'T3']);
    expect(batches()).toEqual([4, 2, 2, 1, 1]);
  });

  it('costs 10 requests at most', async () => {
    // Arrange
    const { read, batches } = reading(fieldsRefused('trackings'));

    // Act and assert
    expect(await read(parcelsOf(100))).toEqual([]);
    expect(batches()).toHaveLength(10);
  });
});

describe('a parcel missing from the answer', () => {
  it('is asked for alone, two a call at most, and is unknown when the carrier knows no such number', async () => {
    // Arrange
    const { read, sentTo } = reading(statusesOf([]), fieldsRefused('tracking'));

    // Act
    const events = await read(parcelsOf(5, { isSameLogin: true }));

    // Assert
    expect(events).toMatchObject([
      { trackingNumber: 'T0', status: null, rawStatus: '', isUnknown: true },
      { trackingNumber: 'T1', status: null, rawStatus: '', isUnknown: true },
    ]);
    expect(sentTo(ROUTES.info)).toEqual([
      '/api/v1/get/tracking/info?tracking=T0',
      '/api/v1/get/tracking/info?tracking=T1',
    ]);
  });

  it.each([undefined, false])('is not asked for when isSameLogin is %s', async (isSameLogin) => {
    // Arrange
    const { read, sentTo } = reading(statusesOf([]), fieldsRefused('tracking'));

    // Act and assert
    expect(await read([{ ...PARCEL, isSameLogin }])).toEqual([]);
    expect(sentTo(ROUTES.info)).toEqual([]);
  });

  it.each<[string, Reply]>([
    ['the parcel', { json: { activity: [] } }],
    ['another refused field', fieldsRefused('other')],
    ['a 401', { status: 401 }],
    ['a 404', { status: 404 }],
    ['a 429', { status: 429 }],
    ['a 500', { status: 500 }],
    ['an HTML page', { text: '<html></html>' }],
    ['nothing', { error: new CarrierNoAnswerError() }],
  ])('is not unknown when the carrier answers %s', async (_name, info) => {
    // Arrange
    const { read, sentTo } = reading(statusesOf([]), info);

    // Act and assert
    expect(await read([OWN_PARCEL])).toEqual([]);
    expect(sentTo(ROUTES.info)).toHaveLength(1);
  });
});
