import { describe, expect, it } from 'vitest';
import type { CarrierCallFailure, CarrierCalls } from '../../application/carrier-calls';
import { ParcelTakeoverService, type TakeoverPorts } from '../../application/parcel-takeover.service';
import { OUTDATED_DETAIL } from '../../domain/constants';
import { hashOf, parcelInputOf } from '../../domain/parcel-input';
import type { ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import { DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { NO_HTTP } from '../fixtures/no-http';
import { SCOPE } from './accounts-world';

const NOW = new Date('2026-12-22T10:00:00Z');
const ORDER = {
  id: '1001',
  storeId: '11',
  orderNumber: '#7',
  buyerNote: null,
  recipient: { name: 'Amina', phoneE164: '+213555000001', wilayaCode: '16', communeOns: 1601, address: null },
  deliveryType: 'home',
  collect: 900,
  items: [],
  exchange: null,
} as unknown as DispatchOrderFacts;
const ACCOUNT = {
  id: '9',
  system: 'noest',
  openingAllowed: true,
  writeOpeningNote: false,
} as unknown as CarrierAccountRecord;
const CURRENT = hashOf(
  parcelInputOf({ reference: 'r1', order: ORDER, account: ACCOUNT, products: new Map(), exchange: null }),
);
const REPORTED = { trackingNumbers: ['T-1'], reportedAt: NOW };
const OTHER = { trackingNumbers: ['T-9'], reportedAt: NOW };
const PARCEL = {
  id: '5',
  codOrderId: '1001',
  storeId: '11',
  carrierAccountId: '9',
  reference: 'r1',
  state: 'failed',
  callStartedAt: NOW,
  trackingNumber: null,
  inputHash: CURRENT,
  reasonDetail: null,
} as unknown as ParcelRecord;

interface Given {
  readonly row?: Partial<ParcelRecord>;
  /** The carrier's number for `r1`, or null when it has no such parcel. */
  readonly number?: string | null;
  readonly failure?: CarrierCallFailure;
  readonly known?: readonly ParcelRecord[];
  /** What is still to be asked about after the loop. */
  readonly left?: readonly ParcelRecord[];
  readonly exchange?: DispatchOrderFacts['exchange'];
  /** The original's delivered parcel, for an exchange. */
  readonly original?: ParcelRecord;
  readonly returnedGoods?: TakeoverPorts['returnedGoods'];
  readonly ports?: (ports: TakeoverPorts) => Partial<TakeoverPorts>;
}

const NO_GOODS: TakeoverPorts['returnedGoods'] = { of: () => Promise.resolve([]) };

function takeoverOf(given: Given = {}) {
  const { row, number = 'T-1', failure, known = [], left = [], exchange = null } = given;
  const { original, returnedGoods = NO_GOODS } = given;
  const parcel = { ...PARCEL, ...row };
  const adapter = new DispatchingCarrier('finds', { supportsExchange: true });
  if (number !== null) adapter.parcels.push({ input: { reference: 'r1' } as never, trackingNumber: number });
  const taken: unknown[] = [];
  const asked: string[] = [];
  const found: (string | null | undefined)[] = [];
  const told: string[] = [];
  const call: CarrierCalls['call'] = async (_scope, _id, work) => {
    if (failure !== undefined) return { ok: false, failure };
    const signal = new AbortController().signal;
    return { ok: true, value: await work(adapter, {} as never, { signal, http: NO_HTTP(signal) }) };
  };
  const ports: TakeoverPorts = {
    parcels: {
      find: () => Promise.resolve(parcel),
      ofOrders: (_scope, ids) =>
        Promise.resolve(original !== undefined && ids.includes(original.codOrderId) ? [original] : [parcel]),
      ofTracking: () => Promise.resolve(known),
      unconfirmed: (_scope, _account, { limit }) => Promise.resolve(limit === 1 ? left : [parcel]),
      asked: (_scope, id, _at, number) => (asked.push(id), found.push(number), Promise.resolve()),
    },
    due: { unconfirmedDue: () => Promise.resolve([{ id: '5', businessId: SCOPE.businessId }]) },
    scopes: { of: () => Promise.resolve(SCOPE) },
    accounts: { find: () => Promise.resolve(ACCOUNT) },
    calls: { call },
    orders: { findForDispatch: () => Promise.resolve([{ ...ORDER, exchange }]) },
    products: { of: () => Promise.resolve(new Map()) },
    returnedGoods,
    adapters: { find: () => adapter },
    settlement: {
      takeOver: async (scope, _id, accepted, version) => {
        const outdated = await version.isOutdated(scope, parcel);
        if (outdated && !version.takesOutdated) return 'leftOutdated';
        taken.push({ ...accepted, outdated });
        return { heldIn: null, outdated };
      },
    },
    signals: {
      takenOver: ({ outdated }) => told.push(outdated ? 'taken_outdated' : 'taken'),
      leftOutdated: () => told.push('left_outdated'),
      takeoverFaulted: ({ error }) => told.push(error),
    },
    now: () => NOW,
  };
  const service = new ParcelTakeoverService({ ...ports, ...given.ports?.(ports) });
  return { service, adapter, taken, asked, found, told };
}

describe('ParcelTakeoverService, a reported number we do not know (issue 662)', () => {
  it('takes over the parcel the carrier answers with that number', async () => {
    const { service, taken, told } = takeoverOf();

    const heard = await service.byNumbers(SCOPE, '9', REPORTED);

    expect(heard).toBe('done');
    expect(taken).toEqual([expect.objectContaining({ trackingNumber: 'T-1', outdated: false })]);
    expect(told).toEqual(['taken']);
  });

  it('adopts nothing for another number, and remembers the one the parcel has', async () => {
    const { service, taken, found } = takeoverOf();

    await service.byNumbers(SCOPE, '9', OTHER);

    expect({ taken, found }).toEqual({ taken: [], found: ['T-1'] });
  });

  it('notes a parcel the carrier does not have, so unknown numbers do not ask again at once', async () => {
    const { service, asked } = takeoverOf({ number: null });

    await service.byNumbers(SCOPE, '9', OTHER);

    expect(asked).toEqual(['5']);
  });

  it('asks nothing for a number we know', async () => {
    const { service, adapter } = takeoverOf({ known: [{ ...PARCEL, trackingNumber: 'T-1' }] });

    await service.byNumbers(SCOPE, '9', REPORTED);

    expect(adapter.finds).toBe(0);
  });

  it.each<CarrierCallFailure>([
    { kind: 'no_answer' },
    { kind: 'bucket_empty', retryAfterSeconds: 3 },
    { kind: 'auth' },
  ])('hears the report again while a parcel could not be asked about (%j)', async (failure) => {
    const { service, asked } = takeoverOf({ failure, left: [PARCEL] });

    expect(await service.byNumbers(SCOPE, '9', REPORTED)).toBe('unanswered');
    // Noted as asked only when a request reached the carrier.
    expect(asked).toEqual(failure.kind === 'bucket_empty' ? [] : ['5']);
  });

  it('is done with a number once every parcel it may be of was asked about', async () => {
    const { service } = takeoverOf({ number: null });

    expect(await service.byNumbers(SCOPE, '9', OTHER)).toBe('done');
  });

  it('records a moving parcel of an older version, and says so', async () => {
    const { service, taken, told } = takeoverOf({ row: { inputHash: 'an earlier version' } });

    await service.byNumbers(SCOPE, '9', REPORTED);

    expect(taken).toEqual([expect.objectContaining({ outdated: true })]);
    expect(told).toEqual(['taken_outdated']);
  });
});

describe('ParcelTakeoverService, the timed check (issue 662)', () => {
  it('takes over a parcel of the current order and notes it was asked', async () => {
    const { service, taken, asked } = takeoverOf();

    expect(await service.runDue()).toEqual({ checked: 1, failed: 0 });

    expect(taken).toHaveLength(1);
    expect(asked).toEqual(['5']);
  });

  it.each([{ inputHash: 'an earlier version' }, { reasonDetail: OUTDATED_DETAIL }])(
    'leaves a parcel of an older version for a person (%j)',
    async (row) => {
      const { service, taken, told } = takeoverOf({ row });

      await service.runDue();

      expect({ taken, told }).toEqual({ taken: [], told: ['left_outdated'] });
    },
  );

  it('leaves an exchange that may not leave any more for a person', async () => {
    const exchange = { originalId: '900', isCurrent: false, goodsValue: 900 };
    const { service, taken, told } = takeoverOf({ exchange });

    await service.runDue();

    expect({ taken, told }).toEqual({ taken: [], told: ['left_outdated'] });
  });

  it('takes over a cancelled exchange whose planned return was voided since, as it was sent', async () => {
    const exchange = { originalId: '900', isCurrent: true, goodsValue: 900 };
    const original = {
      ...{ ...PARCEL, id: '4', codOrderId: '900', reference: 'r0', trackingNumber: 'T-0' },
      ...{ state: 'dispatched', trackingStatus: 'delivered', callStartedAt: null },
    } as ParcelRecord;
    const goods = { productId: null, label: 'Scarf', quantity: 1 };
    const sent = parcelInputOf({
      reference: 'r1',
      order: { ...ORDER, exchange },
      account: ACCOUNT,
      products: new Map(),
      exchange: { parcel: { reference: 'r0', trackingNumber: 'T-0' } as never, returned: [goods], goodsValue: 900 },
    });
    const { service, taken } = takeoverOf({
      ...{ exchange, original, row: { inputHash: hashOf(sent) } },
      // Its return is void: the goods are told only to who asks for what was sent.
      returnedGoods: { of: (_scope, _store, { asSent }) => Promise.resolve(asSent === true ? [goods] : []) },
    });

    await service.runDue();

    expect(taken).toEqual([expect.objectContaining({ outdated: false })]);
  });

  it('leaves a parcel the carrier does not have as it was', async () => {
    const { service, taken } = takeoverOf({ number: null });

    await service.runDue();

    expect(taken).toEqual([]);
  });

  it.each<CarrierCallFailure>([{ kind: 'breaker_open' }, { kind: 'bucket_empty', retryAfterSeconds: 3 }])(
    'reaches the 51st parcel although the 50 before it could not be asked about (%j)',
    async (failure) => {
      // Arrange: 50 parcels of an account that takes no call, then one of an account that does
      const lookupAt = new Map(Array.from({ length: 51 }, (_, index) => [String(index + 1), 0]));
      const reached: string[] = [];
      // Each parcel is the only one of its own order.
      const parcelOf = (id: string) => ({
        ...PARCEL,
        id,
        codOrderId: id,
        carrierAccountId: id === '51' ? 'up' : 'down',
      });
      const { service } = takeoverOf({
        ports: (ports) => ({
          parcels: {
            ...ports.parcels,
            find: (_scope, id) => Promise.resolve(parcelOf(id)),
            ofOrders: (_scope, ids) => Promise.resolve(ids.map(parcelOf)),
            asked: (_scope, id) => (lookupAt.set(id, 1), Promise.resolve()),
          },
          due: {
            unconfirmedDue: ({ limit }) => {
              const oldest = [...lookupAt].sort(([, a], [, b]) => a - b).slice(0, limit);
              return Promise.resolve(oldest.map(([id]) => ({ id, businessId: SCOPE.businessId })));
            },
          },
          calls: {
            call: (scope, accountId, work) => {
              if (accountId === 'down') return Promise.resolve({ ok: false, failure });
              reached.push(accountId);
              return ports.calls.call(scope, accountId, work);
            },
          },
        }),
      });

      // Act
      await service.runDue();
      await service.runDue();

      // Assert
      expect(reached).toEqual(['up']);
    },
  );

  it('notes a parcel as asked when the lookup throws, so it does not stay first', async () => {
    const { service, asked } = takeoverOf({
      ports: () => ({ calls: { call: () => Promise.reject(new TypeError('boom')) } }),
    });

    expect(await service.runDue()).toEqual({ checked: 0, failed: 1 });

    expect(asked).toEqual(['5']);
  });
});
