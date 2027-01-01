import { describe, expect, it } from 'vitest';
import { DoubtSettlement } from '../../application/doubt-settlement';
import type { ParcelRecord } from '../../domain/parcel';
import { SCOPE } from './accounts-world';
import { MADE, NOW, SENT, type SettlementGiven, settlementWorld } from './settlement-world';

const FOUND = {
  accepted: { trackingNumber: 'T-1', carrierParcelId: null, trackingStatus: 'to-desk' },
  by: 'carrier',
  isOutdated: () => Promise.resolve(false),
} as const;
const CANNOT_FOLLOW = { sentAgain: { kind: 'refused' }, sent: SENT } as const;
const SECOND = { id: '6', reference: 'r2', state: 'dispatched', trackingNumber: 'T-0' } as const;

const settlementOf = (given: SettlementGiven, row: Partial<ParcelRecord> = {}) => {
  const world = settlementWorld({
    ...given,
    parcels: [{ state: 'failed', callStartedAt: NOW, ...row }, ...(given.parcels ?? [])],
  });
  const { parcelSteps: steps, store: parcels, ownOrder, journal } = world;
  const units = { stillHeld: () => Promise.resolve(true), leftByHand: () => Promise.resolve(false) };
  const accounts = { share: () => Promise.resolve(true) };
  return { ...world, doubts: new DoubtSettlement({ steps, parcels, accounts, units, ownOrder, journal }) };
};

describe('the units of a found parcel, against a count since they left', () => {
  const UNITS = { storeId: '11', leftWith: '70', originId: 'origin of 5', wasSentAgain: false };

  it('are checked for the order made for it', async () => {
    const { doubts, kept } = settlementOf(CANNOT_FOLLOW);

    await doubts.carrierHasIt(SCOPE, '5', FOUND);

    const { codOrderId, fulfilmentId } = MADE;
    expect(kept).toEqual([{ ...UNITS, codOrderId, fulfilmentId }]);
  });

  it('are checked as sent again when another parcel took the same units to the carrier', async () => {
    const { doubts, kept } = settlementOf({ sent: SENT, parcels: [{ ...SECOND, fulfilmentId: '70' }] });

    await doubts.carrierHasIt(SCOPE, '5', FOUND);

    expect(kept).toMatchObject([{ leftWith: '70', wasSentAgain: true }]);
  });

  it('are checked when the first order takes them anew, also beside a second parcel that was taken back', async () => {
    const { doubts, kept } = settlementOf({ sentAgain: { kind: 'opened', fulfilmentId: '71' } });

    await doubts.carrierHasIt(SCOPE, '5', FOUND);
    await doubts.keepUnitsOffTheShelf(SCOPE, { codOrderId: '1001', storeId: '11' });

    expect(kept).toEqual([{ ...UNITS, codOrderId: '1001', fulfilmentId: '71' }]);
  });

  it('are left alone while the order still holds those that left', async () => {
    const { doubts, kept } = settlementOf({});

    await doubts.carrierHasIt(SCOPE, '5', FOUND);

    expect(kept).toEqual([]);
  });
});
