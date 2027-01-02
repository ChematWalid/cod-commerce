import type { DispatchRequest } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DispatchPlanner } from '../../application/dispatch-plan';
import { DispatchService } from '../../application/dispatch.service';
import { RegisteredDispatchOrigins } from '../../application/dispatch-origins.registry';
import type { NewParcel, ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import type { DispatchOrigins, OriginsFound } from '../../domain/ports/dispatch-origins.port';
import type { DispatchBatchRecord } from '../../domain/ports/dispatch-request.port';
import { DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { SCOPE } from './accounts-world';

const orderOf = (id: string, status = 'Confirmed') =>
  ({
    ...{ id, orderId: `v${id}`, storeId: '11', assigneeId: null, status, carrierAccountId: '9', exchange: null },
    recipient: { phoneE164: '+213555000001', wilayaCode: '16', communeOns: 1601 },
  }) as unknown as DispatchOrderFacts;
const UNITS_AT = [{ item: 'Kaftan', location: 'Depot', quantity: 2 }];
const EVERYTHING = { locations: new Set(['11']), units: new Set(['11']) };
const NOTHING = { locations: new Set<string>(), units: new Set<string>() };

interface Given {
  readonly found?: OriginsFound;
  readonly orders?: readonly DispatchOrderFacts[];
  readonly sight?: typeof EVERYTHING;
  readonly takenMeanwhile?: readonly string[];
}

function dispatchOf({ found = new Map(), orders = [orderOf('1')], sight = EVERYTHING, takenMeanwhile = [] }: Given) {
  const asked: { orders: string[]; requested: string | undefined }[] = [];
  const remembered: unknown[] = [];
  const batches: DispatchBatchRecord[] = [];
  const inserted: ParcelRecord[] = [];
  const origins: DispatchOrigins = {
    resolve: (_scope, among, requested) => {
      asked.push({ orders: among.map(({ id }) => id), requested });
      return Promise.resolve(found);
    },
    remember: (_scope, parcels) => Promise.resolve(void remembered.push(...parcels)),
    originOf: () => Promise.resolve(null),
    wentOut: () => Promise.resolve(),
    keepCounted: () => Promise.resolve([]),
    goneForGood: () => Promise.resolve(),
    countedSince: () => Promise.resolve([]),
    backOnShelf: () => Promise.resolve({ kind: 'settled', products: [] }),
    openAt: () => Promise.resolve(new Map()),
    reroutedOf: () => Promise.resolve(null),
  };
  const planner = new DispatchPlanner({
    orders: { placesOf: () => Promise.resolve(orders), findForDispatch: () => Promise.resolve(orders) },
    parcels: { ofOrders: () => Promise.resolve([]) },
    accounts: {
      shareAll: () =>
        Promise.resolve([{ id: '9', system: 'noest', status: 'active' } as unknown as CarrierAccountRecord]),
    },
    adapters: { find: () => new DispatchingCarrier('finds') },
    places: { check: () => Promise.resolve({ wilaya: true, commune: true }) },
    stock: { shortOrdersOf: () => Promise.resolve(new Set()) },
    origins,
    units: { stillHeld: () => Promise.resolve(true) },
  });
  let lastId = 100;
  const service = new DispatchService<null>({
    reach: { run: (_ctx, work) => work({ scope: SCOPE, storeIds: ['11'] }) },
    planner,
    parcels: {
      ofOrders: () => Promise.resolve(inserted),
      insertAbsent: (_scope, parcels: readonly NewParcel[]) => {
        const batchOf = (parcel: NewParcel) => (takenMeanwhile.includes(parcel.codOrderId) ? '1' : parcel.batchId);
        const rows = parcels.map((parcel) => ({ ...parcel, batchId: batchOf(parcel), state: 'dispatching' }));
        return Promise.resolve(void inserted.push(...(rows as unknown as ParcelRecord[])));
      },
    },
    batches: {
      newId: () => String((lastId += 1)),
      insert: (_scope, batch) => Promise.resolve(void batches.push(batch)),
    },
    activity: { dispatchAsked: () => Promise.resolve() },
    queue: { add: () => Promise.resolve() },
    signals: { preflightRefused: () => undefined, notQueued: () => undefined, batch: (work) => work() },
    requesterOf: () => Promise.resolve(null),
    origins,
    sightOf: () => Promise.resolve(sight),
    answerableStoresOf: () => Promise.resolve(new Set()),
  });
  const start = (more: object = {}) =>
    service.start(null, { ids: orders.map(({ id }) => id), ...more } as unknown as DispatchRequest);
  return { start, asked, remembered, batches, inserted };
}

const from = (originId: string) => ({ kind: 'from', originId }) as const;
const SHORT = { kind: 'locationShort', unitsAt: UNITS_AT } as const;

describe('where the parcels of a dispatch leave from', () => {
  it('is kept with each parcel the request opened, not with one another request opened first', async () => {
    const found = new Map([
      ['1', from('7')],
      ['2', from('7')],
    ]);
    const world = dispatchOf({ found, orders: [orderOf('1'), orderOf('2')], takenMeanwhile: ['2'] });

    await world.start({ locationId: '7' });

    expect(world.asked).toEqual([{ orders: ['1', '2'], requested: '7' }]);
    expect(world.remembered).toEqual([
      { parcelId: world.inserted[0]?.id, codOrderId: '1', storeId: '11', originId: '7' },
    ]);
  });

  it('is asked only for orders that may go', async () => {
    const world = dispatchOf({ orders: [orderOf('1', 'Pending')] });

    await world.start();

    expect(world.asked).toEqual([]);
  });

  it('refuses an order its location lacks units for, says where they are, and keeps that out of the batch', async () => {
    const world = dispatchOf({ found: new Map([['1', SHORT]]) });

    const { preflightFailures } = await world.start();

    const failure = { codOrderId: '1', reason: 'locationShort', detail: null };
    expect(preflightFailures).toEqual([{ ...failure, unitsAt: UNITS_AT }]);
    expect(world.batches[0]?.preflightFailures).toEqual([failure]);
    expect(world.inserted).toEqual([]);
  });

  it.each([
    ['locations', { ...NOTHING, units: new Set(['11']) }],
    ['units', { ...NOTHING, locations: new Set(['11']) }],
  ])('says nothing of where the units are to a member who may not see the %s', async (_what, sight) => {
    const world = dispatchOf({ found: new Map([['1', SHORT]]), sight });

    const { preflightFailures } = await world.start();

    expect(preflightFailures).toEqual([{ codOrderId: '1', reason: 'locationShort', detail: null }]);
  });

  it('may be named only by a member who sees the locations of every order of the request', async () => {
    const world = dispatchOf({ sight: NOTHING });

    await expect(world.start({ locationId: '7' })).rejects.toMatchObject({ code: 'carriers.location-forbidden' });

    expect([world.asked, world.batches]).toEqual([[], []]);
  });

  it.each([
    ['unknownLocation', 'carriers.location-not-found'],
    ['locationUnavailable', 'carriers.location-unavailable'],
  ] as const)('refuses the whole request, with nothing written: %s', async (found, code) => {
    const world = dispatchOf({ found });

    await expect(world.start({ locationId: '7' })).rejects.toMatchObject({ code });

    expect([world.batches, world.inserted, world.remembered]).toEqual([[], [], []]);
  });

  it('is nowhere until a warehouse registers, and only one may', async () => {
    const origins = new RegisteredDispatchOrigins();
    const orders = [{ id: '1', storeId: '11', items: [] }];

    expect(await origins.resolve(SCOPE, orders, undefined)).toEqual(new Map());
    expect(await origins.resolve(SCOPE, orders, '7')).toBe('unknownLocation');
    origins.register(origins);
    expect(() => {
      origins.register(origins);
    }).toThrow('already registered');
  });
});
