import { CARRIER_CALL_TIMEOUT_MS, DISPATCH_LEASE_MS } from '../../domain/constants';
import { describe, expect, it } from 'vitest';
import type { CarrierCallFailure, CarrierCalls } from '../../application/carrier-calls';
import { CarrierHandover } from '../../application/carrier-handover';
import type { ParcelPatch, ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import { DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { NO_HTTP } from '../fixtures/no-http';
import { SCOPE } from './accounts-world';

const NOW = new Date('2026-12-22T10:00:00Z');
const LEASE = new Date(NOW.getTime() + DISPATCH_LEASE_MS);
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
const PARCEL = { id: '5', codOrderId: '1001', storeId: '11', reference: 'r1', attempts: 0, callStartedAt: null };
const ACCOUNT = { id: '9', system: 'noest', openingAllowed: true, writeOpeningNote: false } as CarrierAccountRecord;

/** A handover whose guarded call runs its work on `signal`, or fails with `failure`. */
function handoverOf(given: { signal?: AbortSignal; failure?: CarrierCallFailure; row?: Partial<ParcelRecord> } = {}) {
  const adapter = new DispatchingCarrier('neither');
  const row = { ...PARCEL, ...given.row } as ParcelRecord;
  const steps: string[] = [];
  adapter.script.push((_input, make) => (steps.push('create'), Promise.resolve(make())));
  const { signal = new AbortController().signal, failure } = given;
  const call: CarrierCalls['call'] = async (_scope, _id, work) => {
    if (failure !== undefined) return { ok: false, failure };
    try {
      return { ok: true, value: await work(adapter, { credentials: {} } as never, { signal, http: NO_HTTP(signal) }) };
    } catch {
      return { ok: false, failure: { kind: 'no_answer' } };
    }
  };
  const handover = new CarrierHandover({
    calls: { call },
    adapters: { find: () => adapter },
    orders: { findForDispatch: () => Promise.resolve([ORDER]) },
    products: { of: () => Promise.resolve(new Map()) },
    parcels: {
      find: () => Promise.resolve(row),
      updateHeld: (_scope, _id, _lease, patch: ParcelPatch) => {
        steps.push(`mark ${Object.keys(patch).sort().join(',')}`);
        Object.assign(row, patch);
        return Promise.resolve(true);
      },
      accept: () => (steps.push('accept'), Promise.resolve('saved')),
    },
    now: () => NOW,
  });
  const claim = { parcel: { ...row }, lease: LEASE };
  return { run: () => handover.run(SCOPE, claim, ACCOUNT), adapter, steps };
}

describe('CarrierHandover (B1)', () => {
  it('saves that a call started before it asks for the parcel, and the number after', async () => {
    // Arrange
    const { run, steps } = handoverOf();

    // Act
    const result = await run();

    // Assert
    expect(result).toEqual({ kind: 'accepted' });
    expect(steps).toEqual(['mark attempts,callStartedAt,inputHash,openingAllowed', 'create', 'accept']);
  });

  it('asks for nothing when the time ran out while it was saving that', async () => {
    // Arrange: the caller gave up on the call, so a parcel made now would be nobody's
    const { run, adapter } = handoverOf({ signal: AbortSignal.abort() });

    // Act
    const result = await run();

    // Assert
    expect(adapter.creates).toEqual([]);
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer' });
  });

  it.each([
    [12, 12],
    [86_400, 300],
    [Number.NaN, 30],
    [-5, 30],
  ])('waits %s s after a 429 as %s s', async (asked, waited) => {
    // Act
    const result = await handoverOf({ failure: { kind: 'rate_limited', retryAfterSeconds: asked } }).run();

    // Assert
    expect(result).toMatchObject({ kind: 'later', delaySeconds: waited, callStartedAt: null });
  });

  it.each<[CarrierCallFailure['kind'], string]>([
    ['auth', 'carrierAuthFailed'],
    ['credentials_unreadable', 'carrierAuthFailed'],
    ['breaker_open', 'carrierUnavailable'],
    ['account_missing', 'carrierUnavailable'],
    ['business_suspended', 'businessSuspended'],
  ])('ends at once after %s, as %s', async (kind, reason) => {
    // Act
    const result = await handoverOf({ failure: { kind } as CarrierCallFailure }).run();

    // Assert
    expect(result).toEqual({ kind: 'failed', reason, detail: null, callStartedAt: null });
  });

  it('holds a parcel for longer than a call may take', () => {
    expect(DISPATCH_LEASE_MS).toBeGreaterThan(CARRIER_CALL_TIMEOUT_MS);
  });
});
