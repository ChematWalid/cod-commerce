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
  const UNITS = { parcelId: '5', storeId: '11', codOrderId: '1001', originId: 'origin of 5', otherParcelIds: [] };
  const ofFirst = { codOrderId: '1001', storeId: '11' };

  it('are judged for the order made for it', async () => {
    const { doubts, kept } = settlementOf(CANNOT_FOLLOW);

    await doubts.carrierHasIt(SCOPE, '5', FOUND);

    const { codOrderId, fulfilmentId } = MADE;
    expect(kept).toEqual([{ ...UNITS, codOrderId, fulfilmentId }]);
  });

  it('are not called short when a count had left them out', async () => {
    const { doubts } = settlementOf({ ...CANNOT_FOLLOW, countedOut: MADE.shortVariantIds });

    expect(await doubts.carrierHasIt(SCOPE, '5', FOUND)).toMatchObject({ kind: 'ownOrder', shortVariantIds: [] });
  });

  it('are judged against the other parcels the carrier is known to have, and no other', async () => {
    const silent = { ...SECOND, id: '4', reference: 'r0', state: 'failed', trackingNumber: null } as const;
    const { doubts, kept } = settlementOf({ sent: SENT, parcels: [SECOND, silent] });

    await doubts.carrierHasIt(SCOPE, '5', FOUND);

    expect(kept).toMatchObject([{ otherParcelIds: ['6'] }]);
  });

  it.each([
    ['anew', '71'],
    ['as it still holds them', '70'],
  ])('are judged when the first order follows it %s', async (_how, fulfilmentId) => {
    const { doubts, kept } = settlementOf({ sentAgain: { kind: 'opened', fulfilmentId } });

    await doubts.carrierHasIt(SCOPE, '5', FOUND);

    expect(kept).toEqual([{ ...UNITS, fulfilmentId }]);
  });

  it('are only taken out again when another parcel is taken back: nobody knows yet whether it left', async () => {
    const { doubts, kept, outs } = settlementOf({ sentAgain: { kind: 'opened', fulfilmentId: '71' } });

    await doubts.keepUnitsOffTheShelf(SCOPE, ofFirst);

    expect([kept, outs]).toEqual([[], [['5', '71']]]);
  });
});

describe('the units of a parcel that never left, against a count while it was out', () => {
  const BESIDE = { parcelId: '5', storeId: '11', codOrderId: '1001', originId: 'origin of 5' };
  const silent = { id: '4', reference: 'r0', state: 'failed', callStartedAt: NOW } as const;

  it.each(['member', 'carrier'] as const)('are judged once the %s says so, after they were given back', async (by) => {
    const { doubts, neverLeft, steps } = settlementOf({});

    await doubts.neverSent(SCOPE, '5', by);
    await doubts.neverSent(SCOPE, '5', by);

    expect(steps).toContain('release 70');
    expect(neverLeft).toEqual([{ ...BESIDE, otherParcelIds: [] }]);
  });

  it('are judged against every other parcel that may have them, and not those that ended', async () => {
    const ended = { ...silent, id: '3', reference: 'r9', callStartedAt: null };
    const { doubts, neverLeft } = settlementOf({ parcels: [SECOND, silent, ended] });

    await doubts.neverSent(SCOPE, '5', 'member');

    expect(neverLeft).toEqual([{ ...BESIDE, otherParcelIds: ['6', '4'] }]);
  });

  it('are not judged when the parcel was found and got its own order', async () => {
    const { doubts, neverLeft } = settlementOf(CANNOT_FOLLOW);

    await doubts.carrierHasIt(SCOPE, '5', FOUND);

    expect(neverLeft).toEqual([]);
  });
});
