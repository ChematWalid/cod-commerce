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
