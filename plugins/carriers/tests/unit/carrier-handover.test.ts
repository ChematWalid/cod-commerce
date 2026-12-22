import { CARRIER_LIMITS, type CarrierCapabilities } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type CarrierCallFailure, type CarrierCalls, OwnStepError } from '../../application/carrier-calls';
import { CarrierHandover } from '../../application/carrier-handover';
import { CARRIER_CALL_TIMEOUT_MS, DISPATCH_LEASE_MS } from '../../domain/constants';
import { loginStampOf } from '../../domain/login-stamp';
import type { ParcelPatch, ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import { type DispatchFake, DispatchingCarrier } from '../fixtures/dispatching-carrier';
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
const PARCEL = {
  id: '5',
  codOrderId: '1001',
  storeId: '11',
  reference: 'r1',
  attempts: 0,
  callStartedAt: null,
  carrierAccountId: '9',
};
const LOGIN = { config: { baseUrl: 'https://api.invalid' }, credentialsVersion: 1 };
const ACCOUNT = {
  ...LOGIN,
  id: '9',
  system: 'noest',
  openingAllowed: true,
  writeOpeningNote: false,
} as unknown as CarrierAccountRecord;
/** What a first create marks beside its start. */
const SENT = 'inputHash,loginStamp,openingAllowed';

const secondsAgo = (seconds: number): Date => new Date(NOW.getTime() - seconds * 1_000);

interface Given {
  readonly kind?: DispatchFake;
  readonly capabilities?: Partial<CarrierCapabilities>;
  readonly signal?: AbortSignal;
  readonly failure?: CarrierCallFailure;
  readonly row?: Partial<ParcelRecord>;
  /** The login the call itself reveals, when it was saved after the account was read. */
  readonly revealed?: typeof LOGIN;
  readonly updateHeld?: () => Promise<boolean>;
  readonly saved?: 'saved' | 'over';
}

/** A handover whose guarded call runs its work on `signal`, or fails with `failure`. */
function handoverOf(given: Given = {}) {
  const adapter = new DispatchingCarrier(given.kind ?? 'neither', given.capabilities);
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
        if (given.updateHeld !== undefined) return given.updateHeld();
        steps.push(`mark ${Object.keys(patch).sort().join(',')}`);
        Object.assign(row, patch);
        return Promise.resolve(true);
      },
      accept: () => (steps.push('accept'), Promise.resolve(given.saved ?? 'saved')),
    },
    signals: { answerUnsaved: (parcel) => lost.push(parcel) },
    now: () => NOW,
  });
  const claim = { parcel: { ...row }, lease: LEASE };
  return { run: () => handover.run(SCOPE, claim, ACCOUNT), adapter, steps, row, lost };
}

describe('CarrierHandover (B1)', () => {
  it('saves that a call started before it asks for the parcel, and the number after', async () => {
    // Arrange
    const { run, steps } = handoverOf();

    // Act
    const result = await run();

    // Assert
    expect(result).toEqual({ kind: 'accepted' });
    expect(steps).toEqual([`mark attempts,callStartedAt,${SENT}`, 'create', 'accept']);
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

describe('CarrierHandover after an unanswered create (B1)', () => {
  const GRACE = CARRIER_LIMITS.createGraceSeconds;
  const unanswered = (secondsSince: number, more: Partial<ParcelRecord> = {}): Partial<ParcelRecord> => ({
    callStartedAt: secondsAgo(secondsSince),
    attempts: 1,
    inputHash: 'an earlier version',
    loginStamp: loginStampOf(LOGIN),
    ...more,
  });

  it('gives a slow carrier well over the time of one call', () => {
    expect(GRACE * 1_000).toBeGreaterThanOrEqual(2 * CARRIER_CALL_TIMEOUT_MS);
  });

  it('believes no "none" before the grace is over: it waits the rest and leaves the start of the create alone', async () => {
    // Arrange
    const row = unanswered(35);
    const { run, adapter, steps } = handoverOf({ kind: 'finds', row });

    // Act
    const result = await run();

    // Assert
    const { callStartedAt } = row;
    expect(result).toEqual({ kind: 'later', why: 'create_grace', delaySeconds: GRACE - 35, callStartedAt });
    expect(steps).toEqual(['mark attempts']);
    expect(adapter.creates).toEqual([]);
  });

  it('creates once the grace is over, and only then marks a new start', async () => {
    // Arrange
    const { run, steps, row } = handoverOf({ kind: 'finds', row: unanswered(GRACE) });

    // Act
    const result = await run();

    // Assert
    expect(result).toEqual({ kind: 'accepted' });
    expect(steps).toEqual(['mark attempts', `mark attempts,callStartedAt,${SENT}`, 'create', 'accept']);
    expect(row).toMatchObject({ callStartedAt: NOW, attempts: 2 });
  });

  it('waits longer for a carrier that says it needs it, never shorter', async () => {
    // Act
    const [slow, fast] = await Promise.all(
      [600, 1].map((lateCreateSeconds) =>
        handoverOf({ kind: 'finds', capabilities: { lateCreateSeconds }, row: unanswered(35) }).run(),
      ),
    );

    // Assert
    expect(slow).toMatchObject({ kind: 'later', delaySeconds: 565 });
    expect(fast).toMatchObject({ kind: 'later', delaySeconds: GRACE - 35 });
  });

  it('does not wait for a carrier that dedupes, unless the order changed since', async () => {
    // Arrange: such a carrier would answer a late first parcel as if it were the new version
    const both = { kind: 'finds', capabilities: { idempotentReference: true } } as const;
    const fresh = handoverOf(both);
    await fresh.run();
    const { inputHash } = fresh.row;

    // Act
    const same = await handoverOf({ ...both, row: unanswered(35, { inputHash }) }).run();
    const changed = await handoverOf({ ...both, row: unanswered(35) }).run();

    // Assert
    expect(same).toEqual({ kind: 'accepted' });
    expect(changed).toMatchObject({ kind: 'later', why: 'create_grace' });
  });

  it('ends as unanswered instead of waiting for a call it no longer has', async () => {
    // Act
    const result = await handoverOf({ kind: 'finds', row: unanswered(35, { attempts: 4 }) }).run();

    // Assert
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', callStartedAt: secondsAgo(35) });
  });

  it.each([
    ['finds', { loginStamp: loginStampOf({ ...LOGIN, credentialsVersion: 2 }) }],
    ['finds', { loginStamp: loginStampOf({ ...LOGIN, config: { baseUrl: 'https://other.invalid' } }) }],
    ['finds', { loginStamp: null }],
    ['idempotent', { loginStamp: loginStampOf({ ...LOGIN, credentialsVersion: 2 }) }],
  ] as const)('asks nothing of another login (a carrier that %s, %j)', async (kind, stamp) => {
    // Arrange
    const { run, adapter, steps } = handoverOf({ kind, row: unanswered(GRACE, stamp) });

    // Act
    const result = await run();

    // Assert
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated' });
    expect({ steps, finds: adapter.finds, creates: adapter.creates }).toEqual({ steps: [], finds: 0, creates: [] });
  });

  it('asks nothing when the login was saved between reading the account and calling', async () => {
    // Arrange
    const revealed = { ...LOGIN, credentialsVersion: 2 };
    const { run, adapter, steps } = handoverOf({ kind: 'finds', row: unanswered(GRACE), revealed });

    // Act
    const result = run();

    // Assert: the next attempt reads the new account and ends the parcel
    await expect(result).rejects.toMatchObject({ name: 'LoginChangedError' });
    expect({ steps, finds: adapter.finds, creates: adapter.creates }).toEqual({ steps: [], finds: 0, creates: [] });
  });

  it.each([
    ['our database fails', () => Promise.reject(new Error('database away')), { message: 'database away' }],
    ['the parcel is no longer held', () => Promise.resolve(false), { name: 'ParcelNotHeldError' }],
  ])('starts no call and throws our own fault when %s', async (_case, updateHeld, fault) => {
    // Arrange
    const { run, adapter } = handoverOf({ updateHeld });

    // Act
    const result = run();

    // Assert
    await expect(result).rejects.toMatchObject(fault);
    expect(adapter.creates).toEqual([]);
  });
});

describe('CarrierHandover when the parcel is over before its answer', () => {
  it('says so with our ids, since the carrier may have a parcel nobody follows', async () => {
    // Arrange
    const { run, lost } = handoverOf({ saved: 'over' });

    // Act
    await run();

    // Assert
    expect(lost).toEqual([{ businessId: SCOPE.businessId, parcelId: '5', carrierAccountId: '9', reference: 'r1' }]);
  });
});
