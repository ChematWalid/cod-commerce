import type { DispatchRequest } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DispatchPlanner } from '../../application/dispatch-plan';
import { loginStampOf } from '../../domain/login-stamp';
import type { ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import { type DispatchFake, DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { SCOPE } from './accounts-world';

const ACCOUNT = {
  id: '9',
  system: 'finds',
  status: 'active',
  config: {},
  credentialsVersion: 1,
} as unknown as CarrierAccountRecord;
const ORDER = {
  id: '1',
  orderId: '51',
  storeId: '11',
  status: 'Confirmed',
  carrierAccountId: '9',
  exchange: null,
  recipient: { phoneE164: '+213555000001', wilayaCode: '16', communeOns: 1601 },
} as unknown as DispatchOrderFacts;
const UNANSWERED = {
  id: '5',
  codOrderId: '1',
  storeId: '11',
  carrierAccountId: '9',
  reference: 'r1',
  state: 'failed',
  callStartedAt: new Date('2026-12-22T10:00:00Z'),
  trackingNumber: null,
  foundNumber: null,
  neverSentAt: null,
  ownOrderId: null,
  handledAt: null,
  reasonDetail: null,
  fulfilmentId: '70',
  loginStamp: loginStampOf(ACCOUNT),
} as unknown as ParcelRecord;

const EVERYTHING = { locations: new Set(['11']), units: new Set(['11']) };

const LOCATIONS = [
  { id: 'depot', name: 'Depot', isDefault: false },
  { id: 'shop', name: 'Shop', isDefault: true },
];

interface Given {
  readonly row?: Partial<ParcelRecord>;
  readonly stillHeld?: boolean;
  readonly retryUnanswered?: boolean;
  readonly mayAnswer?: boolean;
  readonly kind?: DispatchFake;
  readonly locationId?: string;
  readonly origin?: string | null;
  readonly beside?: DispatchOrderFacts;
}

const planOf = ({ row, stillHeld = true, retryUnanswered = false, locationId, origin = 'depot', ...given }: Given) => {
  const asked = given.beside === undefined ? [ORDER] : [ORDER, given.beside];
  return new DispatchPlanner({
    orders: { placesOf: () => Promise.resolve(asked), findForDispatch: () => Promise.resolve(asked) },
    parcels: { ofOrders: (_scope, ids) => Promise.resolve(ids.length === 0 ? [] : [{ ...UNANSWERED, ...row }]) },
    accounts: { shareAll: () => Promise.resolve([ACCOUNT]) },
    adapters: { find: () => new DispatchingCarrier(given.kind ?? 'finds') },
    places: { check: () => Promise.resolve({ wilaya: true, commune: true }) },
    stock: { shortOrdersOf: () => Promise.resolve(new Set()) },
    units: { stillHeld: (_scope, { fulfilmentId }) => Promise.resolve(stillHeld && fulfilmentId === '70') },
    origins: {
      resolve: () => Promise.resolve(new Map([['1', { kind: 'from', originId: 'asked for' }]])),
      originOf: (_scope, { id }) => Promise.resolve(id === '5' ? origin : 'of no parcel'),
      openAt: () => Promise.resolve(new Map([['11', LOCATIONS]])),
    },
  }).plan(
    { scope: SCOPE, storeIds: ['11'] },
    { ids: asked.map(({ id }) => id), retryUnanswered, locationId } as unknown as DispatchRequest,
    {
      lock: true,
      sight: EVERYTHING,
      answerableStoreIds: new Set(given.mayAnswer === false ? ['12'] : ['11']),
    },
  );
};

describe('dispatching an order whose earlier parcel got no answer', () => {
  it('goes on under the same reference while the order holds the units that were sent', async () => {
    const plan = await planOf({});

    expect(plan.parcels).toMatchObject([{ reference: 'r1', fulfilmentId: '70' }]);
  });

  it.each([false, true])(
    'leaves from where the units in doubt were taken (new reference: %s)',
    async (retryUnanswered) => {
      const plan = await planOf({ retryUnanswered });

      expect(plan.origins.get('1')).toBe('depot');
    },
  );

  it('never goes for an order made for a found parcel, whatever its carrier, and the others still go', async () => {
    const made = { ...ORDER, id: '2', isForFoundParcel: true, carrierAccountId: null };

    const plan = await planOf({ beside: made });

    expect(plan.failures).toEqual([{ codOrderId: '2', reason: 'madeForFoundParcel', detail: null }]);
    expect(plan.parcels.map(({ codOrderId }) => codOrderId)).toEqual(['1']);
  });

  it('opens a second parcel on the units the one in doubt holds', async () => {
    const plan = await planOf({ retryUnanswered: true });

    expect(plan.parcels).toMatchObject([{ fulfilmentId: '70' }]);
    expect(plan.parcels[0]?.reference).toBeUndefined();
  });

  it.each<[string, Given]>([
    ['the carrier was found to have it', { row: { foundNumber: 'T-1' } }],
    ['the order holds other units since', { stillHeld: false }],
    ['the carrier cannot be asked', { kind: 'neither' }],
  ])('makes no second parcel for who may not answer for parcels of the store when %s', async (_name, given) => {
    const plan = await planOf({ ...given, retryUnanswered: true, mayAnswer: false });

    expect(plan.parcels).toEqual([]);
    expect(plan.failures).toEqual([{ codOrderId: '1', reason: 'resendNotAllowed', detail: null }]);
  });

  it('keeps the first reference for who accepts a risk they may not take, where that is safe', async () => {
    const plan = await planOf({ retryUnanswered: true, mayAnswer: false });

    expect(plan.parcels).toMatchObject([{ reference: 'r1', fulfilmentId: '70' }]);
  });

  it.each([false, true])('refuses another location by name (new reference: %s)', async (retryUnanswered) => {
    const plan = await planOf({ retryUnanswered, locationId: 'shop' });

    expect(plan.failures).toEqual([{ codOrderId: '1', reason: 'locationInDoubt', detail: null }]);
    expect(plan.parcels).toEqual([]);
    expect(plan.origins.get('1')).toBeUndefined();
  });

  it('goes when the location named is the one the units in doubt were taken from', async () => {
    const plan = await planOf({ locationId: 'depot' });

    expect(plan.failures).toEqual([]);
    expect(plan.origins.get('1')).toBe('depot');
  });

  it.each([
    ['shop', []],
    ['depot', [{ codOrderId: '1', reason: 'locationInDoubt', detail: null }]],
  ])('takes a parcel nobody remembered as sent from the default when %s is named', async (locationId, failures) => {
    const plan = await planOf({ origin: null, locationId });

    expect(plan.failures).toEqual(failures);
  });

  it('leaves from any location named once it was answered that the parcel was never sent', async () => {
    const row = { neverSentAt: new Date('2026-12-23T10:00:00Z') };

    const plan = await planOf({ row, locationId: 'shop' });

    expect(plan.failures).toEqual([]);
    expect(plan.origins.get('1')).toBe('asked for');
  });

  it('leaves from the location asked for when the order holds other units since', async () => {
    const plan = await planOf({ stillHeld: false, retryUnanswered: true, locationId: 'shop' });

    expect(plan.origins.get('1')).toBe('asked for');
  });

  it.each<[string, Given, string | null]>([
    ['the carrier was found to have that parcel', { row: { foundNumber: 'T-1' } }, '70'],
    ['the order holds other units since', { stillHeld: false }, null],
    ['the parcel names no units', { row: { fulfilmentId: null } }, null],
  ])('asks the member when %s, and sends again only under a new reference', async (_name, given, fulfilmentId) => {
    const asked = await planOf(given);
    const again = await planOf({ ...given, retryUnanswered: true });

    expect(asked.parcels).toEqual([]);
    expect(asked.failures).toMatchObject([{ codOrderId: '1', reason: 'carrierNoAnswer' }]);
    expect(again.failures).toEqual([]);
    const parcel = { codOrderId: '1', orderId: '51', storeId: '11', carrierAccountId: '9', fulfilmentId };
    expect(again.parcels).toEqual([parcel]);
  });
});
