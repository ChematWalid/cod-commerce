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
} as unknown as DispatchOrderFacts;
const ACCOUNT = {
  id: '9',
  system: 'noest',
  openingAllowed: true,
  writeOpeningNote: false,
} as unknown as CarrierAccountRecord;
const CURRENT = hashOf(parcelInputOf({ reference: 'r1', order: ORDER, account: ACCOUNT, products: new Map() }));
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
}

function takeoverOf({ row, number = 'T-1', failure, known = [] }: Given = {}) {
  const parcel = { ...PARCEL, ...row };
  const adapter = new DispatchingCarrier('finds');
  if (number !== null) adapter.parcels.push({ input: { reference: 'r1' } as never, trackingNumber: number });
  const taken: unknown[] = [];
  const asked: string[] = [];
  const told: string[] = [];
  const call: CarrierCalls['call'] = async (_scope, _id, work) => {
    if (failure !== undefined) return { ok: false, failure };
    const signal = new AbortController().signal;
    return { ok: true, value: await work(adapter, {} as never, { signal, http: NO_HTTP(signal) }) };
  };
  const ports: TakeoverPorts = {
    parcels: {
      find: () => Promise.resolve(parcel),
      ofOrders: () => Promise.resolve([parcel]),
      ofTracking: () => Promise.resolve(known),
      unconfirmed: () => Promise.resolve([parcel]),
      asked: (_scope, id) => (asked.push(id), Promise.resolve()),
    },
    due: { unconfirmedDue: () => Promise.resolve([{ id: '5', businessId: SCOPE.businessId }]) },
    scopes: { of: () => Promise.resolve(SCOPE) },
    accounts: { find: () => Promise.resolve(ACCOUNT) },
    calls: { call },
    orders: { findForDispatch: () => Promise.resolve([ORDER]) },
    products: { of: () => Promise.resolve(new Map()) },
    settlement: { takeOver: (_scope, _id, found) => (taken.push(found), Promise.resolve({ heldIn: null })) },
    signals: {
      takenOver: ({ outdated }) => told.push(outdated ? 'taken_outdated' : 'taken'),
      leftOutdated: () => told.push('left_outdated'),
      takeoverFaulted: ({ error }) => told.push(error),
    },
    now: () => NOW,
  };
  return { service: new ParcelTakeoverService(ports), adapter, taken, asked, told };
}

describe('ParcelTakeoverService, a reported number we do not know (issue 662)', () => {
  it('takes over the parcel the carrier answers with that number', async () => {
    const { service, taken, told } = takeoverOf();

    const heard = await service.byNumbers(SCOPE, '9', ['T-1']);

    expect(heard).toBe('done');
    expect(taken).toEqual([expect.objectContaining({ trackingNumber: 'T-1', reasonDetail: null })]);
    expect(told).toEqual(['taken']);
  });

  it('adopts nothing for another number, and lets the parcel be asked again for its own', async () => {
    const { service, taken, asked } = takeoverOf();

    await service.byNumbers(SCOPE, '9', ['T-9']);

    expect({ taken, asked }).toEqual({ taken: [], asked: [] });
  });

  it('notes a parcel the carrier does not have, so unknown numbers do not ask again at once', async () => {
    const { service, asked } = takeoverOf({ number: null });

    await service.byNumbers(SCOPE, '9', ['T-9']);

    expect(asked).toEqual(['5']);
  });

  it('asks nothing for a number we know', async () => {
    const { service, adapter } = takeoverOf({ known: [{ ...PARCEL, trackingNumber: 'T-1' }] });

    await service.byNumbers(SCOPE, '9', ['T-1']);

    expect(adapter.finds).toBe(0);
  });

  it.each<[CarrierCallFailure, string]>([
    [{ kind: 'no_answer' }, 'unanswered'],
    [{ kind: 'bucket_empty', retryAfterSeconds: 3 }, 'unanswered'],
    [{ kind: 'auth' }, 'done'],
  ])('answers %j as %s, noting nothing', async (failure, heard) => {
    const { service, asked } = takeoverOf({ failure });

    expect(await service.byNumbers(SCOPE, '9', ['T-1'])).toBe(heard);
    expect(asked).toEqual([]);
  });

  it('does not hold back a report that also names a parcel we know', async () => {
    const known = [{ ...PARCEL, trackingNumber: 'T-known' }];
    const { service } = takeoverOf({ failure: { kind: 'no_answer' }, known });

    expect(await service.byNumbers(SCOPE, '9', ['T-known', 'T-1'])).toBe('done');
  });

  it('records a moving parcel of an older version, and says so', async () => {
    const { service, taken, told } = takeoverOf({ row: { inputHash: 'an earlier version' } });

    await service.byNumbers(SCOPE, '9', ['T-1']);

    expect(taken).toEqual([expect.objectContaining({ reasonDetail: OUTDATED_DETAIL })]);
    expect(told).toEqual(['taken_outdated']);
  });
});

describe('ParcelTakeoverService, the timed check (issue 662)', () => {
  it('takes over a parcel of the current order and notes it was asked', async () => {
    const { service, taken, asked } = takeoverOf();

    await service.runDue();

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

  it('leaves a parcel the carrier does not have as it was', async () => {
    const { service, taken } = takeoverOf({ number: null });

    await service.runDue();

    expect(taken).toEqual([]);
  });
});
