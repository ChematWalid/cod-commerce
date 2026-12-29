import { describe, expect, it } from 'vitest';
import { ARRIVAL_CASES } from '../fakes/compensation-cases';
import { compensationWorld, LOST_AT, NOT_LOST_AT } from '../fakes/compensation-world';
import { CALLER } from '../fakes/wallet-world';

const { scope } = CALLER;

describe('the compensation of a lost parcel (D6338)', () => {
  it.each(ARRIVAL_CASES)('%s', async (_name, steps) => {
    const { cases } = compensationWorld();

    for (const step of steps) await step(cases);
  });

  it('names the parcel and its carrier, on the day it was lost, and is reversed on the day it was corrected', async () => {
    const { parcels, lostParcel, carrierAccountId, compensations, entries, wallets } = compensationWorld();
    const lost = lostParcel('31');

    const outcomes = [await parcels.open(scope, lost), await parcels.open(scope, lost)];
    outcomes.push(await parcels.reverse(scope, lost, NOT_LOST_AT), await parcels.reverse(scope, lost, NOT_LOST_AT));

    expect(outcomes).toEqual(['posted', 'repeated', 'posted', 'repeated']);
    const parcel = { endId: '31', parcelId: '71', codOrderId: '10', storeId: '5', carrierAccountId };
    expect(compensations).toMatchObject([{ ...parcel, dueAt: LOST_AT }]);
    expect(entries).toMatchObject([{ kind: 'reversed', amount: null, occurredAt: NOT_LOST_AT, actorId: null }]);
    expect(wallets.entries).toEqual([]);
  });
});
