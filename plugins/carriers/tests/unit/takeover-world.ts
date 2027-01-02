import type { CarrierCapabilities, TenantScope } from '@cod/shared';
import type { CarrierCallFailure, CarrierCalls } from '../../application/carrier-calls';
import { ParcelTakeoverService, type TakeoverPorts } from '../../application/parcel-takeover.service';
import { SentVersion } from '../../application/sent-version';
import { hashOf, parcelInputOf } from '../../domain/parcel-input';
import type { ParcelRecord } from '../../domain/parcel';
import type { ReturnedGoods } from '../../domain/ports/returned-goods.port';
import type { Adoption } from '../../application/doubt-settlement';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import { DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { NO_HTTP } from '../fixtures/no-http';
import { SCOPE } from './accounts-world';

export const NOW = new Date('2026-12-22T10:00:00Z');
export const ORDER = {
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
export const ACCOUNT = {
  id: '9',
  system: 'noest',
  openingAllowed: true,
  writeOpeningNote: false,
} as unknown as CarrierAccountRecord;
const CURRENT = hashOf(
  parcelInputOf({ reference: 'r1', order: ORDER, account: ACCOUNT, products: new Map(), exchange: null }),
);
export const LOGIN = { id: '9', config: {}, credentialsVersion: 1 };
export const REPORTED = { trackingNumbers: ['T-1'], reportedAt: NOW };
export const OTHER = { trackingNumbers: ['T-9'], reportedAt: NOW };
export const PARCEL = {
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
  ownOrderId: null,
  handledAt: null,
  inputHash: CURRENT,
  reasonDetail: null,
} as unknown as ParcelRecord;

export interface Given {
  readonly row?: Partial<ParcelRecord>;
  readonly hasTurn?: boolean;
  readonly number?: string | null;
  readonly failure?: CarrierCallFailure;
  readonly known?: readonly ParcelRecord[];
  readonly handled?: readonly string[];
  readonly later?: ParcelRecord;
  readonly capabilities?: Partial<CarrierCapabilities>;
  readonly adoption?: Adoption;
  readonly left?: readonly ParcelRecord[];
  readonly exchange?: DispatchOrderFacts['exchange'];
  readonly original?: ParcelRecord;
  readonly returnedGoods?: ReturnedGoods;
  readonly ports?: (ports: TakeoverPorts) => Partial<TakeoverPorts>;
}

const NO_GOODS: ReturnedGoods = { of: () => Promise.resolve([]) };

const sentVersionOf = (
  { exchange = null, returnedGoods = NO_GOODS }: Given,
  adapter: DispatchingCarrier,
  ofOrders: TakeoverPorts['parcels']['ofOrders'],
) =>
  new SentVersion({
    parcels: { ofOrders },
    accounts: { find: () => Promise.resolve(ACCOUNT) },
    orders: { findForDispatch: () => Promise.resolve([{ ...ORDER, exchange }]) },
    products: { of: () => Promise.resolve(new Map()) },
    returnedGoods,
    adapters: { find: () => adapter },
  });

export function takeoverOf(given: Given = {}) {
  const { row, number = 'T-1', failure, known = [], left = [], exchange = null } = given;
  const { original, later, capabilities = {}, adoption } = given;
  const handled = new Set(given.handled);
  const parcel = { ...PARCEL, ...row };
  const adapter = new DispatchingCarrier('finds', { supportsExchange: true, ...capabilities });
  if (number !== null) adapter.parcels.push({ input: { reference: 'r1' } as never, trackingNumber: number });
  const taken: unknown[] = [];
  const asked: string[] = [];
  const words: string[] = [];
  const settled: string[] = [];
  const told: string[] = [];
  const givenBack: string[] = [];
  const call: CarrierCalls['call'] = async (_scope, _id, work) => {
    if (failure !== undefined) return { ok: false, failure };
    const signal = new AbortController().signal;
    return { ok: true, value: await work(adapter, LOGIN as never, { signal, http: NO_HTTP(signal) }) };
  };
  const ofOrder = later === undefined ? [parcel] : [later, parcel];
  const ofOrders = (_scope: TenantScope, ids: readonly string[]) =>
    Promise.resolve(original !== undefined && ids.includes(original.codOrderId) ? [original] : ofOrder);
  const ports: TakeoverPorts = {
    unconfirmed: {
      handledAmong: (_scope, _account, numbers) => Promise.resolve(numbers.filter((number) => handled.has(number))),
      unconfirmed: (_scope, _account, { limit }) => Promise.resolve(limit === 1 ? left : [parcel]),
      lookupsUnansweredSince: () => Promise.resolve(0),
      asked: (_scope, id, _at, word) => (asked.push(id), words.push(word), Promise.resolve()),
    },
    parcels: {
      find: () => Promise.resolve(parcel),
      ofOrders,
      ofTracking: () => Promise.resolve(known),
    },
    due: { unconfirmedDue: () => Promise.resolve([{ id: '5', businessId: SCOPE.businessId }]) },
    scopes: { of: () => Promise.resolve(SCOPE) },
    accounts: { find: () => Promise.resolve(ACCOUNT) },
    calls: { call },
    orders: { findForDispatch: () => Promise.resolve([{ ...ORDER, exchange }]) },
    version: sentVersionOf(given, adapter, ofOrders),
    doubts: {
      carrierHasIt: async (scope, _id, { accepted, isOutdated }) => {
        if (adoption !== undefined) return adoption;
        const outdated = await isOutdated(scope, parcel);
        taken.push({ ...accepted, outdated });
        return { kind: 'adopted', heldIn: null, outdated, countedOutVariantIds: [] };
      },
      neverSent: (_scope, id, by) => (settled.push(`${id} by ${by}`), Promise.resolve('settled')),
    },
    turns: {
      take: () => Promise.resolve(given.hasTurn ?? true),
      giveBack: (_scope, { id }) => (givenBack.push(id), Promise.resolve()),
    },
    signals: {
      takenOver: ({ outdated }) => told.push(outdated ? 'taken_outdated' : 'taken'),
      doubtEnded: ({ result }) => told.push(result),
      takeoverFaulted: ({ error }) => told.push(error),
      ownOrder: (work) => work(),
    },
    now: () => NOW,
  };
  const service = new ParcelTakeoverService({ ...ports, ...given.ports?.(ports) });
  return { service, adapter, taken, asked, givenBack, words, settled, told };
}
