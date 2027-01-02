import { describe, expect, it } from 'vitest';
import { DoubtSettlement, type FoundParcel } from '../../application/doubt-settlement';
import type { ParcelRecord } from '../../domain/parcel';
import { SCOPE } from './accounts-world';
import { MADE, NOW, NumberTaken, SENT, type SettlementGiven, settlementWorld } from './settlement-world';

const LOST = { state: 'failed', callStartedAt: NOW } as const;
const ACCEPTED = { trackingNumber: 'T-1', carrierParcelId: null, trackingStatus: 'to-desk' } as const;
const byCarrier: FoundParcel = { accepted: ACCEPTED, by: 'carrier', isOutdated: () => Promise.resolve(false) };
const byMember: FoundParcel = { ...byCarrier, by: 'member' };
const SAID_NEVER = { neverSentAt: NOW, neverSentBy: 'member' } as const;
const CHANGED = { kind: 'refused' } as const;
const CANNOT_FOLLOW = { sentAgain: CHANGED, sent: SENT } as const;

function doubtsOf(row: Partial<ParcelRecord> = {}, given: SettlementGiven = {}, hasAccount = true) {
  const world = settlementWorld({ ...given, parcels: [{ ...LOST, ...row }, ...(given.parcels ?? [])] });
  const accounts = { share: () => Promise.resolve(hasAccount) };
  const { parcelSteps: steps, store: parcels, ownOrder, journal } = world;
  const units = {
    stillHeld: () => Promise.resolve(given.sentAgain === undefined),
    leftByHand: () => Promise.resolve(given.leftByHand === true),
  };
  return { ...world, doubts: new DoubtSettlement({ steps, parcels, accounts, units, ownOrder, journal }) };
}

describe('the carrier has a parcel it never confirmed', () => {
  it('ships what was sent and ends the doubt', async () => {
    const { doubts, steps, rows } = doubtsOf();

    const adoption = await doubts.carrierHasIt(SCOPE, '5', byCarrier);

    expect(adoption).toEqual({ kind: 'adopted', outdated: false, heldIn: null, countedOutVariantIds: [] });
    expect(steps).toEqual(['lock exchanged by 1001', 'lock', 'as sent 70', 'ship 70', 'announce']);
    expect(rows.get('5')).toMatchObject({ state: 'dispatched', trackingNumber: 'T-1', callStartedAt: null });
  });

  it('marks a parcel sent with older contact details', async () => {
    const { doubts, rows } = doubtsOf();

    await doubts.carrierHasIt(SCOPE, '5', { ...byCarrier, isOutdated: () => Promise.resolve(true) });

    expect(rows.get('5')).toMatchObject({ state: 'dispatched', reasonDetail: 'outdated' });
  });

  it.each<[string, Partial<ParcelRecord>, SettlementGiven]>([
    ['the order changed', {}, { sentAgain: CHANGED }],
    ['another parcel carries the order', {}, { parcels: [{ id: '6', reference: 'r2', state: 'dispatched' }] }],
    ['a member said it was never sent', SAID_NEVER, {}],
  ])('only records its number when %s', async (_name, row, given) => {
    const { doubts, steps, rows } = doubtsOf(row, given);

    const adoption = await doubts.carrierHasIt(SCOPE, '5', byCarrier);

    expect(adoption).toEqual({ kind: 'notAdopted', isNewlyFound: true, isNoteOnly: false });
    expect(rows.get('5')).toMatchObject({ state: 'failed', foundNumber: 'T-1', trackingNumber: null });
    expect(steps.filter((step) => step.startsWith('ship'))).toEqual([]);
  });

  it('is told apart from one found before', async () => {
    const { doubts } = doubtsOf({ foundNumber: 'T-1' }, { sentAgain: CHANGED });

    expect(await doubts.carrierHasIt(SCOPE, '5', byCarrier)).toEqual({
      ...{ kind: 'notAdopted', isNewlyFound: false, isNoteOnly: false },
    });
  });

  it('ships after "never sent" once a member answers for the parcel that was found', async () => {
    const { doubts, rows } = doubtsOf({ ...SAID_NEVER, foundNumber: 'T-1' });

    expect(await doubts.carrierHasIt(SCOPE, '5', byMember)).toMatchObject({ kind: 'adopted' });
    expect(rows.get('5')).toMatchObject({ foundNumber: null, neverSentAt: null, neverSentBy: null });
  });

  it('refuses a number another live parcel of the account has', async () => {
    const taken = { id: '6', codOrderId: '1002', state: 'dispatched', trackingNumber: 'T-1' } as const;
    const { doubts, patches } = doubtsOf({}, { parcels: [taken] });

    expect(await doubts.carrierHasIt(SCOPE, '5', byMember)).toEqual({ kind: 'numberTaken' });
    expect(patches).toEqual([]);
  });

  it.each<[string, Partial<ParcelRecord>, boolean]>([
    ['the parcel is confirmed', { state: 'dispatched', trackingNumber: 'T-0' }, true],
    ['no call was started', { callStartedAt: null }, true],
    ['the account is deleted', {}, false],
    ['it was already answered that it was never sent', SAID_NEVER, true],
  ])('changes nothing when %s', async (_name, row, hasAccount) => {
    const { doubts, patches } = doubtsOf(row, {}, hasAccount);

    expect(await doubts.carrierHasIt(SCOPE, '5', byMember)).toBeNull();
    expect(patches).toEqual([]);
  });
});

describe('an order of its own for a parcel its first order cannot follow', () => {
  const LIVE_PARCEL = { id: '6', reference: 'r2', state: 'dispatched' } as const;
  it.each<[string, Partial<ParcelRecord>, SettlementGiven]>([
    ['the order changed', { sentOrder: SENT }, { sentAgain: CHANGED }],
    ['another parcel carries the order', {}, { sent: SENT, parcels: [LIVE_PARCEL] }],
    [
      'the carrier said before that it had none',
      { neverSentAt: NOW, neverSentBy: 'carrier', sentOrder: SENT },
      CANNOT_FOLLOW,
    ],
  ])('is made and sent off under the same number when %s', async (_name, row, given) => {
    const { doubts, rows, remembered, steps } = doubtsOf({ reference: 'r1', batchId: '8', ...row }, given);

    const adoption = await doubts.carrierHasIt(SCOPE, '5', byCarrier);

    const { codOrderId, orderNumber, shortVariantIds } = MADE;
    expect(adoption).toEqual({ kind: 'ownOrder', codOrderId, orderNumber, shortVariantIds });
    expect(rows.get('5')).toMatchObject({ state: 'failed', ownOrderId: '2001', foundNumber: 'T-1', sentOrder: null });
    expect(rows.get('900')).toMatchObject({
      ...{ codOrderId: '2001', orderId: '201', fulfilmentId: '90', state: 'dispatched', trackingNumber: 'T-1' },
      ...{ reference: 'r1', batchId: '8', carrierAccountId: '9' },
    });
    expect(remembered).toEqual(['900 from origin of 5']);
    expect(steps).toEqual(expect.arrayContaining(['make of 1001 with T-1 from origin of 5', 'ship 90', 'announce']));
  });

  it('gives back the units the first order still held for the parcel', async () => {
    const { doubts, steps } = doubtsOf({}, CANNOT_FOLLOW);

    await doubts.carrierHasIt(SCOPE, '5', byCarrier);

    expect(steps.at(-1)).toBe('release 70');
  });

  it('waits for a click after a member said "never sent", then is made', async () => {
    const { doubts, rows } = doubtsOf({ ...SAID_NEVER, sentOrder: SENT }, { sentAgain: CHANGED });

    const heard = await doubts.carrierHasIt(SCOPE, '5', byCarrier);
    const clicked = await doubts.carrierHasIt(SCOPE, '5', byMember);

    expect([heard?.kind, clicked?.kind]).toEqual(['notAdopted', 'ownOrder']);
    expect(rows.get('5')).toMatchObject({ ownOrderId: '2001' });
  });

  it('closes the parcel: what its carrier says later changes nothing', async () => {
    const { doubts, rows } = doubtsOf({}, CANNOT_FOLLOW);
    await doubts.carrierHasIt(SCOPE, '5', byCarrier);
    const closed = rows.get('5');

    const again = [await doubts.carrierHasIt(SCOPE, '5', byCarrier), await doubts.neverSent(SCOPE, '5', 'carrier')];

    expect(again).toEqual([null, null]);
    expect(rows.get('5')).toEqual(closed);
  });

  it.each<[string, SettlementGiven]>([
    ['a product was deleted since', { ...CANNOT_FOLLOW, productDeleted: true }],
    ['nothing tells what was sent', { sentAgain: CHANGED }],
  ])('is not made when %s', async (_name, given) => {
    const { doubts, rows } = doubtsOf({}, given);

    expect(await doubts.carrierHasIt(SCOPE, '5', byCarrier)).toMatchObject({ kind: 'notAdopted' });
    expect(rows.get('5')).toMatchObject({ foundNumber: 'T-1', ownOrderId: null });
  });

  it.each([
    ['is refused, so the first order follows the parcel', 'failed', 'adopted'],
    ['is accepted, so an order is made', 'dispatched', 'ownOrder'],
  ] as const)('waits while another parcel is being sent, until that one %s', async (_name, ended, outcome) => {
    const sibling = { id: '6', reference: 'r2', state: 'dispatching' } as const;
    const { doubts, rows } = doubtsOf({}, { sent: SENT, parcels: [sibling] });

    const heard = await doubts.carrierHasIt(SCOPE, '5', byCarrier);
    rows.set('6', { ...rows.get('6'), state: ended } as ParcelRecord);
    const later = await doubts.carrierHasIt(SCOPE, '5', byCarrier);

    expect([heard?.kind, later?.kind]).toEqual(['notAdopted', outcome]);
  });

  it('fails as one typed error, and is not tried when only a note is asked', async () => {
    const { doubts, rows } = doubtsOf({}, { ...CANNOT_FOLLOW, making: new Error('no stock level') });

    await expect(doubts.carrierHasIt(SCOPE, '5', byCarrier)).rejects.toMatchObject({
      ...{ code: 'carriers.own-order-failed', parcel: { id: '5' } },
    });
    await doubts.carrierHasIt(SCOPE, '5', { ...byCarrier, isNoteOnly: true });
    expect(rows.get('5')).toMatchObject({ foundNumber: 'T-1', ownOrderId: null, sentOrder: SENT });
  });

  it('passes a number taken meanwhile on as it is', async () => {
    const { doubts } = doubtsOf({}, { ...CANNOT_FOLLOW, making: new NumberTaken() });

    await expect(doubts.carrierHasIt(SCOPE, '5', byCarrier)).rejects.toBeInstanceOf(NumberTaken);
  });
});

describe('a found parcel whose order was marked as shipped by hand', () => {
  const BY_HAND = { ...CANNOT_FOLLOW, leftByHand: true } as const;

  it('is followed again by that order, which says so, and no order is made', async () => {
    const { doubts, rows, followed, steps } = doubtsOf({}, BY_HAND);

    expect(await doubts.carrierHasIt(SCOPE, '5', byCarrier)).toMatchObject({ kind: 'adopted' });
    expect(rows.get('5')).toMatchObject({ state: 'dispatched', trackingNumber: 'T-1', fulfilmentId: '70' });
    expect(followed).toEqual(['1001']);
    expect(steps.some((step) => step.startsWith('make'))).toBe(false);
  });

  it('waits for a click when a member said "never sent"', async () => {
    const { doubts } = doubtsOf(SAID_NEVER, BY_HAND);

    const heard = await doubts.carrierHasIt(SCOPE, '5', byCarrier);
    const clicked = await doubts.carrierHasIt(SCOPE, '5', byMember);

    expect([heard?.kind, clicked?.kind]).toEqual(['notAdopted', 'adopted']);
  });

  it('gets an order of its own when another parcel carries the first one', async () => {
    const parcels = [{ id: '6', reference: 'r2', state: 'dispatched' }] as const;
    const { doubts, followed } = doubtsOf({}, { ...BY_HAND, parcels });

    expect(await doubts.carrierHasIt(SCOPE, '5', byCarrier)).toMatchObject({ kind: 'ownOrder' });
    expect(followed).toEqual([]);
  });
});

describe('what a parcel was sent with', () => {
  it('is kept when the doubt ends, and dropped once the order follows the parcel', async () => {
    const { doubts, rows } = doubtsOf({}, { sent: SENT });

    await doubts.neverSent(SCOPE, '5', 'member');
    const kept = rows.get('5')?.sentOrder;
    await doubts.carrierHasIt(SCOPE, '5', byCarrier);
    await doubts.carrierHasIt(SCOPE, '5', byMember);

    expect(kept).toBe(SENT);
    expect(rows.get('5')).toMatchObject({ state: 'dispatched', sentOrder: null });
  });
});

describe('a parcel said never sent without a record of what it held', () => {
  it("never takes today's order for what was sent", async () => {
    const { doubts } = doubtsOf({ ...SAID_NEVER, foundNumber: 'T-1' }, { sentAgain: CHANGED, sent: SENT });

    expect(await doubts.carrierHasIt(SCOPE, '5', byMember)).toMatchObject({ kind: 'notAdopted' });
  });
});

describe('a parcel that was never sent', () => {
  it('gives its units back once and remembers who said so', async () => {
    const { doubts, steps, rows } = doubtsOf();

    expect(await doubts.neverSent(SCOPE, '5', 'member')).toBe('settled');
    expect(await doubts.neverSent(SCOPE, '5', 'member')).toBeNull();

    expect(steps.filter((step) => step.startsWith('release'))).toEqual(['release 70']);
    expect(rows.get('5')).toMatchObject({ neverSentAt: NOW, neverSentBy: 'member', callStartedAt: NOW });
  });

  it('is only saved while another parcel of the order is on its way', async () => {
    const { doubts, steps } = doubtsOf({}, { parcels: [{ id: '6', reference: 'r2', state: 'dispatching' }] });

    expect(await doubts.neverSent(SCOPE, '5', 'member')).toBe('settled');
    expect(steps).toEqual(['lock']);
  });

  it('is refused to a member once the carrier was found to have it', async () => {
    const { doubts, patches } = doubtsOf({ foundNumber: 'T-1' });

    expect(await doubts.neverSent(SCOPE, '5', 'member')).toBe('found');
    expect(patches).toEqual([]);
  });

  it('drops the warning when the carrier cancelled it, without a second release', async () => {
    const { doubts, steps, rows } = doubtsOf({ ...SAID_NEVER, foundNumber: 'T-1' });

    expect(await doubts.neverSent(SCOPE, '5', 'carrier')).toBeNull();
    expect(rows.get('5')).toMatchObject({ foundNumber: null, neverSentBy: 'member' });
    expect(steps).toEqual(['lock']);
  });
});

describe('taking back the parcel that carried the order beside one in doubt', () => {
  it('keeps the units of the one in doubt off the shelf', async () => {
    const { doubts, rows, sentFrom } = doubtsOf({}, { sentAgain: { kind: 'opened', fulfilmentId: '71' } });

    await doubts.keepUnitsOffTheShelf(SCOPE, { codOrderId: '1001', storeId: '11' });

    expect(rows.get('5')).toMatchObject({ state: 'failed', fulfilmentId: '71' });
    expect(sentFrom).toEqual(['origin of 5']);
  });

  it('leaves an order without one alone', async () => {
    const { doubts, steps } = doubtsOf(SAID_NEVER);

    await doubts.keepUnitsOffTheShelf(SCOPE, { codOrderId: '1001', storeId: '11' });

    expect(steps).toEqual([]);
  });
});
