import type { CarrierCapabilities, TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierCallFailure, CarrierCalls } from '../../application/carrier-calls';
import { ParcelTakeoverService, type TakeoverPorts } from '../../application/parcel-takeover.service';
import { SentVersion } from '../../application/sent-version';
import { OUTDATED_DETAIL, TAKEOVER_SETTLED_AFTER_MS } from '../../domain/constants';
import { loginStampOf } from '../../domain/login-stamp';
import { hashOf, parcelInputOf } from '../../domain/parcel-input';
import type { ParcelRecord } from '../../domain/parcel';
import type { ReturnedGoods } from '../../domain/ports/returned-goods.port';
import type { Adoption } from '../../application/doubt-settlement';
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
const LOGIN = { id: '9', config: {}, credentialsVersion: 1 };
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
  foundNumber: null,
  neverSentAt: null,
  inputHash: CURRENT,
  reasonDetail: null,
} as unknown as ParcelRecord;

interface Given {
  readonly row?: Partial<ParcelRecord>;
  /** The carrier's number for `r1`, or null when it has no such parcel. */
  readonly number?: string | null;
  readonly failure?: CarrierCallFailure;
  readonly known?: readonly ParcelRecord[];
  readonly later?: ParcelRecord;
  readonly capabilities?: Partial<CarrierCapabilities>;
  readonly adoption?: Adoption;
  /** What is still to be asked about after the loop. */
  readonly left?: readonly ParcelRecord[];
  readonly exchange?: DispatchOrderFacts['exchange'];
  /** The original's delivered parcel, for an exchange. */
  readonly original?: ParcelRecord;
  readonly returnedGoods?: ReturnedGoods;
  readonly ports?: (ports: TakeoverPorts) => Partial<TakeoverPorts>;
}

const NO_GOODS: ReturnedGoods = { of: () => Promise.resolve([]) };

function takeoverOf(given: Given = {}) {
  const { row, number = 'T-1', failure, known = [], left = [], exchange = null } = given;
  const { original, returnedGoods = NO_GOODS, later, capabilities = {}, adoption } = given;
  const parcel = { ...PARCEL, ...row };
  const adapter = new DispatchingCarrier('finds', { supportsExchange: true, ...capabilities });
  if (number !== null) adapter.parcels.push({ input: { reference: 'r1' } as never, trackingNumber: number });
  const taken: unknown[] = [];
  const asked: string[] = [];
  const words: string[] = [];
  const settled: string[] = [];
  const told: string[] = [];
  const call: CarrierCalls['call'] = async (_scope, _id, work) => {
    if (failure !== undefined) return { ok: false, failure };
    const signal = new AbortController().signal;
    return { ok: true, value: await work(adapter, LOGIN as never, { signal, http: NO_HTTP(signal) }) };
  };
  const ofOrder = later === undefined ? [parcel] : [later, parcel];
  const ofOrders = (_scope: TenantScope, ids: readonly string[]) =>
    Promise.resolve(original !== undefined && ids.includes(original.codOrderId) ? [original] : ofOrder);
  const ports: TakeoverPorts = {
    parcels: {
      find: () => Promise.resolve(parcel),
      ofOrders,
      ofTracking: () => Promise.resolve(known),
      unconfirmed: (_scope, _account, { limit }) => Promise.resolve(limit === 1 ? left : [parcel]),
      asked: (_scope, id, _at, word) => (asked.push(id), words.push(word), Promise.resolve()),
    },
    due: { unconfirmedDue: () => Promise.resolve([{ id: '5', businessId: SCOPE.businessId }]) },
    scopes: { of: () => Promise.resolve(SCOPE) },
    accounts: { find: () => Promise.resolve(ACCOUNT) },
    calls: { call },
    orders: { findForDispatch: () => Promise.resolve([{ ...ORDER, exchange }]) },
    version: new SentVersion({
      parcels: { ofOrders },
      accounts: { find: () => Promise.resolve(ACCOUNT) },
      orders: { findForDispatch: () => Promise.resolve([{ ...ORDER, exchange }]) },
      products: { of: () => Promise.resolve(new Map()) },
      returnedGoods,
      adapters: { find: () => adapter },
    }),
    doubts: {
      carrierHasIt: async (scope, _id, { accepted, isOutdated }) => {
        if (adoption !== undefined) return adoption;
        const outdated = await isOutdated(scope, parcel);
        taken.push({ ...accepted, outdated });
        return { kind: 'adopted', heldIn: null, outdated };
      },
      neverSent: (_scope, id, by) => (settled.push(`${id} by ${by}`), Promise.resolve('settled')),
    },
    signals: {
      takenOver: ({ outdated }) => told.push(outdated ? 'taken_outdated' : 'taken'),
      doubtEnded: ({ result }) => told.push(result),
      takeoverFaulted: ({ error }) => told.push(error),
    },
    now: () => NOW,
  };
  const service = new ParcelTakeoverService({ ...ports, ...given.ports?.(ports) });
  return { service, adapter, taken, asked, words, settled, told };
}

describe('ParcelTakeoverService, a reported number we do not know (issue 662)', () => {
  it('takes over the parcel the carrier answers with that number', async () => {
    const { service, taken, told } = takeoverOf();

    const heard = await service.byNumbers(SCOPE, '9', REPORTED);

    expect(heard).toBe('done');
    expect(taken).toEqual([expect.objectContaining({ trackingNumber: 'T-1', outdated: false })]);
    expect(told).toEqual(['taken']);
  });

  it('takes over a parcel the carrier answers with another number too', async () => {
    const { service, taken, words } = takeoverOf();

    await service.byNumbers(SCOPE, '9', OTHER);

    expect({ taken: taken.length, words }).toEqual({ taken: 1, words: ['answered'] });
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
    'takes over a parcel of an older version with its notice (%j)',
    async (row) => {
      const { service, taken, told } = takeoverOf({ row });

      await service.runDue();

      expect(taken).toEqual([expect.objectContaining({ outdated: true })]);
      expect(told).toEqual(['taken_outdated']);
    },
  );

  it.each([
    ['tells once of a parcel its order cannot follow', true, ['not_adopted']],
    ['stays silent about one it told of before', false, []],
  ])('%s', async (_name, isNewlyFound, expected) => {
    const { service, told } = takeoverOf({ adoption: { kind: 'notAdopted', isNewlyFound } });

    await service.runDue();

    expect(told).toEqual(expected);
  });

  const LONG_AGO = new Date(NOW.getTime() - TAKEOVER_SETTLED_AFTER_MS);
  const SURE = { number: null, capabilities: { notFoundIsProof: 'every-parcel' } } as const;
  const SURE_ROW = { callStartedAt: LONG_AGO, loginStamp: loginStampOf(LOGIN) };
  const EXCHANGE = { originalId: '900', isCurrent: true, goodsValue: 900 };

  it('settles a parcel the carrier proves it does not have', async () => {
    const { service, settled, told } = takeoverOf({ ...SURE, row: SURE_ROW });

    await service.runDue();

    expect({ settled, told }).toEqual({ settled: ['5 by carrier'], told: ['none'] });
  });

  it.each<[string, Given]>([
    ['too early', { ...SURE, row: { ...SURE_ROW, callStartedAt: new Date(LONG_AGO.getTime() + 1) } }],
    ['another login', { ...SURE, row: { ...SURE_ROW, loginStamp: 'another' } }],
    ['a carrier that declares nothing', { number: null, row: SURE_ROW }],
    [
      'an exchange where only plain parcels are proof',
      {
        ...{ number: null, row: SURE_ROW, exchange: EXCHANGE },
        capabilities: { notFoundIsProof: 'all-but-exchanges' },
      },
    ],
    ['an outage', { ...SURE, row: SURE_ROW, failure: { kind: 'no_answer' } }],
    ['a refused login', { ...SURE, row: SURE_ROW, failure: { kind: 'auth' } }],
    ['a later parcel of its reference', { ...SURE, row: SURE_ROW, later: { ...PARCEL, id: '6' } }],
  ])('settles nothing on what is no proof: %s', async (_name, given) => {
    const { service, settled } = takeoverOf(given);

    await service.runDue();

    expect(settled).toEqual([]);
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
