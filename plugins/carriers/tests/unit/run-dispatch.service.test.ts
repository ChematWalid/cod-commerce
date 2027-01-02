import { describe, expect, it } from 'vitest';
import { DispatchAgainError, QueueAwayError, RunDispatchService } from '../../application/run-dispatch.service';
import type { ParcelRecord } from '../../domain/parcel';
import type { DispatchSignals } from '../../domain/ports/dispatch-job.port';
import { SCOPE } from './accounts-world';

const NOW = new Date('2026-12-22T10:00:00Z');
const PARCEL = { id: '5', carrierAccountId: '9', trackingNumber: null, createdAt: NOW } as unknown as ParcelRecord;
const JOB = { jobId: 'dsp-5', parcelId: '5', businessId: SCOPE.businessId };

/** One attempt whose handover fails, on a parcel this job still holds or not; answers why each put-off was. */
async function failedAttempt(held: boolean): Promise<string[]> {
  const putOff: string[] = [];
  const service = new RunDispatchService({
    settlement: {
      claim: () => Promise.resolve({ kind: 'claimed', claim: { parcel: PARCEL, lease: NOW } }),
      endAfterError: () => Promise.resolve(null),
      endInsteadOfPutOff: () => Promise.resolve(null),
    } as never,
    handover: { run: () => Promise.reject(new TypeError('synthetic')) } as never,
    accounts: { find: () => Promise.resolve(null) },
    parcels: { updateHeld: () => Promise.resolve(held) },
    queue: { later: () => Promise.resolve() },
    signals: {
      parcel: (work: () => Promise<void>) => work(),
      started: () => undefined,
      putOff: ({ why }: { why: string }) => putOff.push(why),
    } as unknown as DispatchSignals,
    now: () => NOW,
    random: () => 0,
  });
  await expect(service.run(SCOPE, JOB)).rejects.toThrow('synthetic');
  return putOff;
}

describe('RunDispatchService, an attempt that fails', () => {
  it('says it is put off only while it still holds the parcel', async () => {
    // Act
    const [holding, lost] = [await failedAttempt(true), await failedAttempt(false)];

    // Assert
    expect(holding).toEqual(['TypeError']);
    expect(lost).toEqual([]);
  });
});

describe('RunDispatchService, a parcel put off', () => {
  it.each([
    ['gives the call back when nothing was sent', 'bucket_empty', { attempts: 3 }],
    ['counts a try for an open breaker, though no call started', 'breaker_open', { attempts: 4 }],
    ['leaves a call the carrier refused counted', 'rate_limited', {}],
  ])('%s, and keeps the mark of an earlier create', async (_name, why, attempts) => {
    // Arrange: the handover counted the call before the adapter was asked
    const callStartedAt = new Date('2026-12-22T09:50:00Z');
    const saved: unknown[] = [];
    const parcel = { ...PARCEL, attempts: 3, callStartedAt };
    const service = new RunDispatchService({
      settlement: {
        claim: () => Promise.resolve({ kind: 'claimed', claim: { parcel, lease: NOW } }),
        endInsteadOfPutOff: () => Promise.resolve(null),
      } as never,
      handover: { run: () => Promise.resolve({ kind: 'later', why, delaySeconds: 60, callStartedAt }) } as never,
      accounts: { find: () => Promise.resolve(null) },
      parcels: { updateHeld: (_scope, _id, _lease, patch) => Promise.resolve(saved.push(patch) > 0) },
      queue: { later: () => Promise.resolve() },
      signals: {
        parcel: (work: () => Promise<void>) => work(),
        started: () => undefined,
        putOff: () => undefined,
      } as unknown as DispatchSignals,
      now: () => NOW,
      random: () => 0,
    });

    // Act
    await service.run(SCOPE, JOB);

    // Assert
    const nextAttemptAt = new Date(NOW.getTime() + 60_000);
    // Free a moment before its own job runs, which must not find it held (issue 623).
    const claimedUntil = new Date(nextAttemptAt.getTime() - 1_000);
    expect(saved).toEqual([{ claimedUntil, nextAttemptAt, callStartedAt, ...attempts }]);
  });
});

async function putOffFor(why: string, isTooOld: boolean) {
  const told: string[] = [];
  const delays: number[] = [];
  let rows = 0;
  const service = new RunDispatchService({
    settlement: {
      claim: () => Promise.resolve({ kind: 'claimed', claim: { parcel: PARCEL, lease: NOW } }),
      endInsteadOfPutOff: (_scope: unknown, _claim: unknown, { reason }: { reason: string }) =>
        Promise.resolve(isTooOld ? { parcel: PARCEL, reason } : null),
    } as never,
    handover: { run: () => Promise.resolve({ kind: 'later', why, delaySeconds: 60, callStartedAt: null }) } as never,
    accounts: { find: () => Promise.resolve(null) },
    parcels: { updateHeld: () => Promise.resolve((rows += 1) > 0) },
    queue: { later: (_job, delayMs) => Promise.resolve(void delays.push(delayMs)) },
    signals: {
      parcel: (work: () => Promise<void>) => work(),
      started: () => undefined,
      putOff: () => undefined,
      failed: ({ reason }: { reason: string }) => told.push(reason),
    } as unknown as DispatchSignals,
    now: () => NOW,
    random: () => 1,
  });
  await service.run(SCOPE, JOB);
  return { told, delays, rows };
}

describe('RunDispatchService, a parcel without an answer yet', () => {
  it.each([
    ['bucket_empty', 'carrierRateLimited'],
    ['rate_limited', 'carrierRateLimited'],
    ['breaker_open', 'carrierUnavailable'],
    ['not_reached', 'carrierUnavailable'],
    ['account_changed', 'dispatchFailed'],
    ['create_grace', 'dispatchFailed'],
  ])('ends once it waited too long, instead of being put off for %s', async (why, reason) => {
    expect(await putOffFor(why, true)).toEqual({ told: [reason], delays: [], rows: 0 });
  });

  it.each([
    ['create_grace', 60_000],
    ['bucket_empty', 120_000],
  ])('spreads what waits for a turn, never the fixed time a carrier takes: %s', async (why, delayMs) => {
    expect(await putOffFor(why, false)).toEqual({ told: [], delays: [delayMs], rows: 1 });
  });
});

describe('RunDispatchService, a put-off whose next job cannot be added (issue 623)', () => {
  it("frees the parcel, so the queue's own retry finds it, and does not give it up", async () => {
    // Arrange: a row that is only written by whoever holds it
    let claimedUntil: Date | null = NOW;
    let givenUp = 0;
    const service = new RunDispatchService({
      settlement: {
        claim: () => Promise.resolve({ kind: 'claimed', claim: { parcel: PARCEL, lease: NOW } }),
        endAfterError: () => Promise.resolve(((givenUp += 1), null)),
        endInsteadOfPutOff: () => Promise.resolve(null),
      } as never,
      handover: {
        run: () => Promise.resolve({ kind: 'later', why: 'rate_limited', delaySeconds: 60, callStartedAt: null }),
      } as never,
      accounts: { find: () => Promise.resolve(null) },
      parcels: {
        updateHeld: (_scope, _id, lease, patch) => {
          if (claimedUntil?.getTime() !== lease.getTime()) return Promise.resolve(false);
          claimedUntil = patch.claimedUntil ?? null;
          return Promise.resolve(true);
        },
      },
      queue: { later: () => Promise.reject(new Error('Connection is closed.')) },
      signals: {
        parcel: (work: () => Promise<void>) => work(),
        started: () => undefined,
        putOff: () => undefined,
      } as unknown as DispatchSignals,
      now: () => NOW,
      random: () => 0,
    });

    // Act
    await expect(service.run(SCOPE, JOB)).rejects.toBeInstanceOf(QueueAwayError);

    // Assert
    expect(claimedUntil).toBeNull();
    expect(givenUp).toBe(0);
  });
});

describe('RunDispatchService, a claim that fails (issue 627)', () => {
  /** A job whose claim throws; `endAfterError` answers what giving up came to. */
  function broken(endAfterError: () => Promise<unknown>, error: Error = new TypeError('synthetic')) {
    const told: string[] = [];
    const service = new RunDispatchService({
      settlement: { claim: () => Promise.reject(error), endAfterError } as never,
      handover: {} as never,
      accounts: { find: () => Promise.resolve(null) },
      parcels: { updateHeld: () => Promise.resolve(true) },
      queue: { later: () => Promise.resolve() },
      signals: {
        parcel: (work: () => Promise<void>) => work(),
        failed: ({ reason }: { reason: string }) => told.push(reason),
        giveUpFailed: ({ error }: { error: string }) => told.push(error),
      } as unknown as DispatchSignals,
      now: () => NOW,
      random: () => 0,
    });
    return { run: () => service.run(SCOPE, JOB), told };
  }

  it.each([
    [
      'says so when the parcel is given up',
      () => Promise.resolve({ parcel: PARCEL, reason: 'dispatchFailed' }),
      'dispatchFailed',
    ],
    ['says so when giving up fails too', () => Promise.reject(new RangeError('other')), 'RangeError'],
  ])('%s, and throws its own error', async (_name, endAfterError, told) => {
    const world = broken(endAfterError);

    await expect(world.run()).rejects.toThrow('synthetic');

    expect(world.told).toEqual([told]);
  });

  it('gives nothing up when the attempt itself asks to be run again, since its calls are counted', async () => {
    let asked = 0;
    const world = broken(() => ((asked += 1), Promise.resolve(null)), new DispatchAgainError('5', 'no_answer'));

    await expect(world.run()).rejects.toThrow('no_answer');

    expect(asked).toBe(0);
  });

  it('gives nothing up when the database was only away', async () => {
    let asked = 0;
    const away = Object.assign(new Error('synthetic'), { driverError: { code: '57P01' } });
    const world = broken(() => ((asked += 1), Promise.resolve(null)), away);

    await expect(world.run()).rejects.toThrow('synthetic');

    expect(asked).toBe(0);
  });
});

describe('RunDispatchService, a parcel given up on', () => {
  const givingUp = async (find: () => Promise<{ system: string } | null>) => {
    const told: unknown[] = [];
    const service = new RunDispatchService({
      settlement: { fail: () => Promise.resolve({ parcel: PARCEL, reason: 'carrierUnavailable' }) },
      accounts: { find },
      signals: { failed: (signal: unknown) => told.push(signal) },
    } as never);
    return { ended: await service.exhaust(SCOPE, '5'), told };
  };

  it('counts under the system of its account', async () => {
    expect(await givingUp(() => Promise.resolve({ system: 'finds' }))).toMatchObject({
      ended: true,
      told: [{ parcelId: '5', system: 'finds', reason: 'carrierUnavailable' }],
    });
  });

  it('counts under an unknown system, and says why, when the account cannot be read', async () => {
    expect(await givingUp(() => Promise.reject(new TypeError('away')))).toMatchObject({
      ended: true,
      told: [{ parcelId: '5', system: 'unknown', reason: 'carrierUnavailable', accountError: 'TypeError' }],
    });
  });
});
