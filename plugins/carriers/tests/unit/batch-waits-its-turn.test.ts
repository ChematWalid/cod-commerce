import { describe, expect, it } from 'vitest';
import { ParcelSettlement } from '../../application/parcel-settlement';
import { RunDispatchService } from '../../application/run-dispatch.service';
import type { DispatchJob, DispatchSignals } from '../../domain/ports/dispatch-job.port';
import { SCOPE } from './accounts-world';
import { NOW, settlementWorld } from './settlement-world';

const ORDERS = 100;
const CREATES_PER_MINUTE = 8;
const MINUTE_MS = 60_000;

interface Queued {
  readonly job: DispatchJob;
  readonly at: number;
}

function batchOf(ids: readonly string[]) {
  let clock = NOW.getTime();
  const now = () => new Date(clock);
  const world = settlementWorld({
    parcels: ids.map((id) => ({ id, codOrderId: id, attempts: 0, stateAt: NOW, createdAt: NOW })),
    now,
  });
  const jobs: Queued[] = ids.map((parcelId) => ({
    job: { jobId: `dsp-${parcelId}`, parcelId, businessId: SCOPE.businessId },
    at: clock,
  }));
  const ended: string[] = [];
  const createsIn = new Map<number, number>();
  const hasTurn = (): boolean => {
    const minute = Math.floor(clock / MINUTE_MS);
    const used = createsIn.get(minute) ?? 0;
    if (used >= CREATES_PER_MINUTE) return false;
    createsIn.set(minute, used + 1);
    return true;
  };
  const service = new RunDispatchService({
    settlement: new ParcelSettlement(world.parcelSteps),
    handover: {
      run: async (scope: unknown, { parcel }: { parcel: { id: string } }) => {
        if (!hasTurn()) return { kind: 'later', why: 'bucket_empty', delaySeconds: 7.5, callStartedAt: null };
        await world.store.update(scope, parcel.id, { trackingNumber: `T-${parcel.id}` });
        return { kind: 'accepted' };
      },
    } as never,
    accounts: { find: () => Promise.resolve(null) },
    parcels: world.store,
    queue: { later: (job, delayMs) => Promise.resolve(void jobs.push({ job, at: clock + delayMs })) },
    signals: {
      parcel: (work: () => Promise<void>) => work(),
      started: () => undefined,
      succeeded: () => undefined,
      putOff: () => undefined,
      failed: ({ parcelId }: { parcelId: string }) => ended.push(parcelId),
    } as unknown as DispatchSignals,
    now,
    random: () => 1,
  });
  const runAll = async (): Promise<void> => {
    for (;;) {
      jobs.sort((left, right) => left.at - right.at);
      const next = jobs.shift();
      if (next === undefined) return;
      clock = Math.max(clock, next.at);
      await service.run(SCOPE, next.job);
    }
  };
  return { runAll, ended, rows: world.rows, minutesTaken: () => (clock - NOW.getTime()) / MINUTE_MS };
}

describe('a large batch that waits for the rate of its carrier', () => {
  it('is sent whole: 100 orders at 8 a minute', async () => {
    const batch = batchOf(Array.from({ length: ORDERS }, (_, index) => String(index + 1)));

    await batch.runAll();

    expect(batch.ended).toEqual([]);
    expect([...batch.rows.values()].filter(({ state }) => state === 'dispatched')).toHaveLength(ORDERS);
    expect(batch.minutesTaken()).toBeGreaterThan(ORDERS / CREATES_PER_MINUTE - 1);
  });
});
