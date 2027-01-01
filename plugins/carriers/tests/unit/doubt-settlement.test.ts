import { describe, expect, it } from 'vitest';
import { DoubtSettlement, type FoundParcel } from '../../application/doubt-settlement';
import type { ParcelRecord } from '../../domain/parcel';
import { SCOPE } from './accounts-world';
import { NOW, type SettlementGiven, settlementWorld } from './settlement-world';

const LOST = { state: 'failed', callStartedAt: NOW } as const;
const ACCEPTED = { trackingNumber: 'T-1', carrierParcelId: null, trackingStatus: 'to-desk' } as const;
const byCarrier: FoundParcel = { accepted: ACCEPTED, by: 'carrier', isOutdated: () => Promise.resolve(false) };
const byMember: FoundParcel = { ...byCarrier, by: 'member' };
const SAID_NEVER = { neverSentAt: NOW, neverSentBy: 'member' } as const;
const CHANGED = { kind: 'refused' } as const;

function doubtsOf(row: Partial<ParcelRecord> = {}, given: SettlementGiven = {}, hasAccount = true) {
  const world = settlementWorld({ ...given, parcels: [{ ...LOST, ...row }, ...(given.parcels ?? [])] });
  const accounts = { share: () => Promise.resolve(hasAccount) };
  return { ...world, doubts: new DoubtSettlement({ steps: world.parcelSteps, parcels: world.store, accounts }) };
}

describe('the carrier has a parcel it never confirmed', () => {
  it('ships what was sent and ends the doubt', async () => {
    const { doubts, steps, rows } = doubtsOf();

    const adoption = await doubts.carrierHasIt(SCOPE, '5', byCarrier);

    expect(adoption).toEqual({ kind: 'adopted', outdated: false, heldIn: null });
    expect(steps).toEqual(['lock', 'as sent 70', 'ship 70', 'announce']);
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

    expect(adoption).toEqual({ kind: 'notAdopted', isNewlyFound: true });
    expect(rows.get('5')).toMatchObject({ state: 'failed', foundNumber: 'T-1', trackingNumber: null });
    expect(steps.filter((step) => step.startsWith('ship'))).toEqual([]);
  });

  it('is told apart from one found before', async () => {
    const { doubts } = doubtsOf({ foundNumber: 'T-1' }, { sentAgain: CHANGED });

    expect(await doubts.carrierHasIt(SCOPE, '5', byCarrier)).toEqual({ kind: 'notAdopted', isNewlyFound: false });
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
