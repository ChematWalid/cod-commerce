import { type CarrierCapabilities, CarrierUnavailableError } from '@cod/shared';
import type { CarrierCallFailure, CarrierCalls } from '../../application/carrier-calls';
import { CarrierHandover } from '../../application/carrier-handover';
import { OwnStepError } from '../../application/own-step';
import { DISPATCH_LEASE_MS } from '../../domain/constants';
import type { ParcelPatch, ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import type { ReturnedGood } from '../../domain/ports/returned-goods.port';
import { type DispatchFake, DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { NO_HTTP } from '../fixtures/no-http';
import { SCOPE } from './accounts-world';

export const NOW = new Date('2026-12-22T10:00:00Z');
const LEASE = new Date(NOW.getTime() + DISPATCH_LEASE_MS);
const ORDER = {
  id: '1001',
  storeId: '11',
  status: 'Confirmed',
  orderNumber: '#7',
  buyerNote: null,
  recipient: { name: 'Amina', phoneE164: '+213555000001', wilayaCode: '16', communeOns: 1601, address: null },
  deliveryType: 'home',
  collect: 900,
  exchange: null,
  items: [],
} as unknown as DispatchOrderFacts;
const PARCEL = {
  id: '5',
  codOrderId: '1001',
  storeId: '11',
  reference: 'r1',
  attempts: 0,
  callStartedAt: null,
  stateAt: NOW,
  carrierAccountId: '9',
};
export const LOGIN = { config: { baseUrl: 'https://api.invalid' }, credentialsVersion: 1 };
const ACCOUNT = {
  ...LOGIN,
  id: '9',
  system: 'noest',
  openingAllowed: true,
  writeOpeningNote: false,
} as unknown as CarrierAccountRecord;
/** What a first create marks beside its start. */
export const SENT = 'inputHash,loginStamp,openingAllowed';

export const secondsAgo = (seconds: number): Date => new Date(NOW.getTime() - seconds * 1_000);

interface Given {
  readonly kind?: DispatchFake;
  readonly capabilities?: Partial<CarrierCapabilities>;
  readonly isNoneProof?: boolean;
  readonly signal?: AbortSignal;
  readonly failure?: CarrierCallFailure;
  readonly row?: Partial<ParcelRecord>;
  /** The login the call itself reveals, when it was saved after the account was read. */
  readonly revealed?: typeof LOGIN;
  readonly updateHeld?: () => Promise<boolean>;
  readonly saved?: 'saved' | 'over';
  /** What became of the order since its dispatch was asked. */
  readonly status?: DispatchOrderFacts['status'];
  /** The order's link to the order it exchanges, and the parcels of that order. */
  readonly exchange?: DispatchOrderFacts['exchange'];
  readonly originalParcels?: readonly Partial<ParcelRecord>[];
  /** What the exchange takes back, as returns tells it; one unit when absent. */
  readonly returned?: readonly ReturnedGood[];
}

/** A handover whose guarded call runs its work on `signal`, or fails with `failure`. */
export function handoverOf(given: Given = {}) {
  const isNoneProof = given.kind === 'finds' && given.isNoneProof !== false;
  const proof = isNoneProof ? ({ notFoundIsProof: 'every-parcel' } as const) : {};
  const adapter = new DispatchingCarrier(given.kind ?? 'neither', { ...proof, ...given.capabilities });
  const row = { ...PARCEL, ...given.row } as ParcelRecord;
  const steps: string[] = [];
  const lost: unknown[] = [];
  adapter.script.push((_input, make) => (steps.push('create'), Promise.resolve(make())));
  const { signal = new AbortController().signal, failure, revealed = LOGIN } = given;
  const call: CarrierCalls['call'] = async (_scope, _id, work) => {
    if (failure !== undefined) return { ok: false, failure };
    try {
      const view = { ...revealed, credentials: {} } as never;
      return { ok: true, value: await work(adapter, view, { signal, http: NO_HTTP(signal) }) };
    } catch (error: unknown) {
      if (error instanceof OwnStepError) throw error.cause;
      const isNotSent = error instanceof CarrierUnavailableError && error.notSent;
      return { ok: false, failure: isNotSent ? { kind: 'unavailable', notSent: true } : { kind: 'no_answer' } };
    }
  };
  const order = { ...ORDER, status: given.status ?? ORDER.status, exchange: given.exchange ?? null };
  const handover = new CarrierHandover({
    calls: { call },
    adapters: { find: () => adapter },
    orders: { findForDispatch: () => Promise.resolve([order]) },
    products: { of: () => Promise.resolve(new Map()) },
    returnedGoods: { of: () => Promise.resolve(given.returned ?? [{ productId: null, label: 'Mug', quantity: 1 }]) },
    parcels: {
      find: () => Promise.resolve(row),
      updateHeld: (_scope, _id, _lease, patch: ParcelPatch) => {
        if (given.updateHeld !== undefined) return given.updateHeld();
        steps.push(`mark ${Object.keys(patch).sort().join(',')}`);
        Object.assign(row, patch);
        return Promise.resolve(true);
      },
      ofOrders: () => Promise.resolve((given.originalParcels ?? []) as ParcelRecord[]),
      accept: () => (steps.push('accept'), Promise.resolve(given.saved ?? 'saved')),
    },
    signals: { answerUnsaved: (parcel) => lost.push(parcel) },
    now: () => NOW,
  });
  const claim = { parcel: { ...row }, lease: LEASE };
  return { run: () => handover.run(SCOPE, claim, ACCOUNT), adapter, steps, row, lost };
}
