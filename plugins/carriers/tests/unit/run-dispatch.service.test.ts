import { describe, expect, it } from 'vitest';
import { RunDispatchService } from '../../application/run-dispatch.service';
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
    settlement: { claim: () => Promise.resolve({ kind: 'claimed', claim: { parcel: PARCEL, lease: NOW } }) } as never,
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
    ['leaves a call the carrier refused counted', 'rate_limited', {}],
  ])('%s, and keeps the mark of an earlier create', async (_name, why, attempts) => {
    // Arrange: the handover counted the call before the adapter was asked
    const callStartedAt = new Date('2026-12-22T09:50:00Z');
    const saved: unknown[] = [];
    const parcel = { ...PARCEL, attempts: 3, callStartedAt };
    const service = new RunDispatchService({
      settlement: { claim: () => Promise.resolve({ kind: 'claimed', claim: { parcel, lease: NOW } }) } as never,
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
    expect(saved).toEqual([{ claimedUntil: null, nextAttemptAt, callStartedAt, ...attempts }]);
  });
});
