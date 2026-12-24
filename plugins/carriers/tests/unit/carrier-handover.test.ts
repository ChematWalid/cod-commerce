import { CARRIER_LIMITS, CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierCallFailure } from '../../application/carrier-calls';
import { CARRIER_CALL_TIMEOUT_MS, DISPATCH_LEASE_MS } from '../../domain/constants';
import { loginStampOf } from '../../domain/login-stamp';
import type { ParcelRecord } from '../../domain/parcel';
import { answering, refusing } from '../fixtures/dispatching-carrier';
import { SCOPE } from './accounts-world';

import { handoverOf, LOGIN, NOW, secondsAgo, SENT } from './handover-world';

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

describe('CarrierHandover of an exchange (D5310)', () => {
  const exchange = { originalId: '900', isCurrent: true, goodsValue: 4_500 };
  const delivered: Partial<ParcelRecord> = {
    ...({ codOrderId: '900', state: 'dispatched', trackingStatus: 'delivered', carrierAccountId: '9' } as const),
    ...{ reference: 'r0', trackingNumber: 'T-1', carrierParcelId: 'c-1' },
  };
  const able = { exchange, originalParcels: [delivered], capabilities: { supportsExchange: true } };

  it('tells the carrier which delivered parcel comes back', async () => {
    // Arrange
    const { run, adapter } = handoverOf(able);

    // Act
    const result = await run();

    // Assert
    expect(result).toEqual({ kind: 'accepted' });
    expect(adapter.creates).toMatchObject([
      {
        exchangeOf: { reference: 'r0', trackingNumber: 'T-1', carrierParcelId: 'c-1' },
        ...{ exchangeGoods: 'Mug x1', goodsValue: 4_500, collect: 900 },
      },
    ]);
  });

  it.each<[string, object]>([
    ['another exchange took its place', { exchange: { ...exchange, isCurrent: false } }],
    ['the original has no parcel', { originalParcels: [] }],
    ['the parcel never reached the buyer', { originalParcels: [{ ...delivered, trackingStatus: 'returned' }] }],
    ['the parcel has no number', { originalParcels: [{ ...delivered, trackingNumber: null }] }],
    ['the parcel is at another account', { originalParcels: [{ ...delivered, carrierAccountId: '10' }] }],
    ['the parcel is another order’s', { originalParcels: [{ ...delivered, codOrderId: '901' }] }],
    ['the carrier takes no exchange', { capabilities: { supportsExchange: false } }],
    ['no return says what comes back', { returned: [] }],
  ])('asks the carrier for nothing when %s', async (_case, change) => {
    // Arrange
    const { run, adapter, steps } = handoverOf({ ...able, ...change });

    // Act
    const result = await run();

    // Assert
    expect(result).toEqual({ kind: 'failed', reason: 'exchangeUnavailable', detail: null, callStartedAt: null });
    expect([adapter.creates, steps]).toEqual([[], []]);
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
    expect(steps).toEqual([
      'mark attempts',
      // The new create is of another version, so the row stops naming one (issue 691).
      'mark attempts,callStartedAt,inputHash,loginStamp,openingAllowed',
      'create',
      'accept',
    ]);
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

  it.each([
    ['may still make', 35, secondsAgo(35)],
    ['can no longer make', GRACE, null],
  ])(
    'takes a refusal as word of an earlier create the carrier %s a parcel for',
    async (_case, since, callStartedAt) => {
      // Arrange: a carrier that dedupes is asked again at once, while the first create may still run
      const fresh = handoverOf({ kind: 'idempotent' });
      await fresh.run();
      const { inputHash } = fresh.row;
      const { run, adapter } = handoverOf({ kind: 'idempotent', row: unanswered(since, { inputHash }) });
      adapter.script[0] = refusing('carrierRejected');

      // Act
      const result = await run();

      // Assert
      expect(result).toEqual({ kind: 'failed', reason: 'carrierRejected', detail: null, callStartedAt });
    },
  );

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

describe('CarrierHandover, a parcel the carrier already had (issue 691)', () => {
  const GRACE = CARRIER_LIMITS.createGraceSeconds;
  const lost = { callStartedAt: secondsAgo(GRACE), attempts: 1, loginStamp: loginStampOf(LOGIN) };

  /** A first create with no answer, then the order as it is now asked again, answered "duplicate, here it is". */
  async function duplicateAfter(inputHash: string | null, row: Partial<ParcelRecord> = lost) {
    const world = handoverOf({ kind: 'finds', row: { ...row, inputHash } });
    world.adapter.script[0] = answering({ alreadyExisted: true });
    return { ...world, result: await world.run() };
  }

  it('is not accepted when the order changed since the create that made it', async () => {
    // Act
    const { result, steps } = await duplicateAfter('an earlier version');

    // Assert
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated' });
    expect(steps).not.toContain('accept');
  });

  it('is not accepted by the next run either: the new version is not saved for it', async () => {
    // Arrange: the create after the edit ends unclear, say a lookup that failed after "duplicate"
    const unclear = handoverOf({ kind: 'finds', row: { ...lost, inputHash: 'an earlier version' } });
    unclear.adapter.script[0] = () => Promise.reject(new CarrierNoAnswerError());
    await unclear.run();
    const next = handoverOf({ kind: 'finds', row: unclear.row });
    next.adapter.parcels.push({ input: { reference: 'r1' } as never, trackingNumber: 'T-1' });

    // Act
    const result = await next.run();

    // Assert
    expect(unclear.row.inputHash).toBeNull();
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated' });
  });

  it('is not accepted once the order is edited back: the create of the edit may have made the parcel', async () => {
    // Arrange: made or not at the first amount, asked again at another one with no answer, then edited back
    const first = handoverOf();
    await first.run();
    const edited = handoverOf({ kind: 'finds', row: { ...lost, inputHash: 'an earlier version' } });
    edited.adapter.script[0] = () => Promise.reject(new CarrierNoAnswerError());
    await edited.run();

    // Act
    const { result } = await duplicateAfter(edited.row.inputHash);

    // Assert
    expect(result).toMatchObject({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated' });
  });

  it('is accepted when the order is as it was', async () => {
    // Arrange
    const first = handoverOf();
    await first.run();

    // Act
    const { result } = await duplicateAfter(first.row.inputHash);

    // Assert
    expect(result).toEqual({ kind: 'accepted' });
  });

  it('is kept as maybe at the carrier when we knew of no create before', async () => {
    // Act
    const { result } = await duplicateAfter(null, {});

    // Assert
    expect(result).toEqual({ kind: 'failed', reason: 'carrierNoAnswer', detail: 'outdated', callStartedAt: NOW });
  });

  it('is judged the same from a carrier that dedupes and does not say so', async () => {
    // Act
    const result = await handoverOf({
      kind: 'finds',
      capabilities: { idempotentReference: true },
      row: { ...lost, inputHash: 'an earlier version' },
    }).run();

    // Assert
    expect(result).toMatchObject({ kind: 'failed', detail: 'outdated' });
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
