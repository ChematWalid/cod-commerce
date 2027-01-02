import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { ENDED_PARCEL_CASES } from '../fakes/ended-parcel-cases';
import { endedParcelWorld, RETURNED_AT } from '../fakes/ended-parcel-world';
import { CALLER } from '../fakes/wallet-world';

describe('the money of a parcel whose end turns out wrong (D6340)', () => {
  it.each(ENDED_PARCEL_CASES)('%s', async (_name, steps) => {
    const { cases } = endedParcelWorld();

    for (const step of steps) await step(cases);
  });
});

const RECEIVED_AT = new Date('2026-12-11T10:00:00Z');

async function owedBack() {
  const world = endedParcelWorld();
  const { cases } = world;
  await cases.delivered('d1', 3_500);
  await cases.collected(true, { occurredAt: RECEIVED_AT });
  await cases.endTakenBack();
  await cases.heardCorrection('d1', 'delivered');
  return world;
}

describe('a payout owed back', () => {
  it('names the order, parcel and coverage, on the day of the payout, and so does its correction', async () => {
    const { entries, correct, released, orderId, wallets } = await owedBack();

    const correction = await correct('payout-owed-back', 0);

    const [coverageId] = released;
    const [owed] = entries;
    const about = { codOrderId: orderId, parcelId: '71', storeId: '5', occurredAt: RECEIVED_AT };
    expect(entries).toMatchObject([
      { kind: 'payout-owed-back', amount: 3_500, coverageId, ...about, actorId: null },
      { kind: 'payout-owed-back-correction', amount: -3_500, aboutEntryId: owed?.id, ...about, note: 'agreed' },
    ]);
    expect(wallets.activity.at(-1)).toEqual(['payout-owed-back-corrected', correction?.id]);
  });

  it('can be lowered and raised again, never above what was paid', async () => {
    const { correct, state } = await owedBack();

    await correct('payout-owed-back', 0);
    await correct('payout-owed-back', 3_500);

    await expect(correct('payout-owed-back', 3_501)).rejects.toMatchObject({ code: C.CHARGE_ABOVE_PAYOUT });
    expect(state().open).toBe(3_500);
  });

  it('is not corrected once its payout was undone', async () => {
    const { correct, cases, state } = await owedBack();
    await cases.undone(0);

    await expect(correct('payout-owed-back', 0)).rejects.toMatchObject({ code: C.CHARGE_PAYOUT_UNDONE });
    expect(state().open).toBe(0);
  });

  it('is not written for a payout undone while the correction waited for its locks', async () => {
    const { cases, whileNextLockWaits, steps, orderId, entries, orders } = endedParcelWorld();
    await cases.delivered('d1', 3_500);
    await cases.collected(true, {});
    await cases.endTakenBack();
    whileNextLockWaits(async () => {
      await cases.undone(0);
      steps.length = 0;
    });

    await cases.heardCorrection('d1', 'delivered');

    expect(steps).toEqual([`orders ${orderId}`]);
    expect([entries, orders.get(orderId)?.payoutState]).toEqual([[], null]);
  });
});

describe('a fee reversed', () => {
  it('is dated like its fee and names it, as the opening balance needs', async () => {
    const { cases, entries } = endedParcelWorld();
    await cases.heardReturn('r1');

    await cases.heardCorrection('r1', 'returned');

    const [fee] = entries;
    expect(entries.at(-1)).toMatchObject({
      ...{ kind: 'fee-reversed', occurredAt: RETURNED_AT, aboutEntryId: fee?.id },
      ...{ codOrderId: fee?.codOrderId, parcelId: '71', storeId: '5' },
    });
  });

  it('takes the amount billed while it waited for the carrier', async () => {
    const { cases, whileNextLockWaits, entries, correct } = endedParcelWorld();
    await cases.heardReturn('r1');
    whileNextLockWaits(() => correct('return-fee', 300));

    await cases.heardCorrection('r1', 'returned');

    expect(entries.map(({ amount }) => amount)).toEqual([350, -50, -300]);
  });

  it('claims its key after it locked the order, as a return told without its end does, and before the carrier', async () => {
    const { cases, ports, steps, orderId, carrierAccountId } = endedParcelWorld();
    await cases.cameBack('r1', 500);
    await cases.heardReturn('r1');
    await cases.collected(true, { charges: 0 });
    const [claimed, orders] = [vi.spyOn(ports.keys, 'claim'), vi.spyOn(ports.cash, 'lockOrders')];
    const read = vi.spyOn(ports.collections, 'standingCoverageOf');
    steps.length = 0;

    await cases.heardCorrection('r1', 'returned');

    const carrier = `carrier ${carrierAccountId}`;
    expect(steps).toEqual([`orders ${orderId}`, carrier, 'collection', carrier]);
    expect(claimed.mock.lastCall).toEqual([CALLER.scope, 'fee:r1']);
    expect(claimed.mock.invocationCallOrder[0]).toBeGreaterThan(orders.mock.invocationCallOrder[0] ?? Infinity);
    expect(claimed.mock.invocationCallOrder[0]).toBeLessThan(read.mock.invocationCallOrder[0] ?? 0);
  });
});

describe('what a corrected end tells', () => {
  it('is one delivery released, and nothing when it is heard again', async () => {
    const { cases, outcomes } = await owedBack();

    await cases.heardCorrection('d1', 'delivered');

    expect(outcomes).toEqual(['recorded', 'delivery.released']);
  });

  it('is one return fee reversed, and nothing when it is heard again', async () => {
    const { cases, outcomes } = endedParcelWorld();
    await cases.heardReturn('r1');

    await cases.heardCorrection('r1', 'returned');
    await cases.heardCorrection('r1', 'returned');

    expect(outcomes).toEqual(['return_fee.reversed']);
  });
});
