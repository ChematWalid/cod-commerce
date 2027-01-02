import { ORDER_CARRIER_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { SCOPE } from './accounts-world';
import { CALLER, type Given, HAS_IT, ORDER_ID, serviceOf } from './settle-doubt-world';
import { MADE, NOW, SENT } from './settlement-world';

describe('a member answers for a parcel in doubt', () => {
  it('saves "never sent" once, and tells the second member the answer given', async () => {
    const { settle, answered, ended } = serviceOf();

    const settled = await settle({ answer: 'neverSent' });
    const second = settle({ answer: 'neverSent' });

    await expect(second).rejects.toMatchObject({ code: C.PARCEL_ANSWERED, answer: 'neverSent' });
    expect(settled).toEqual({ outcome: 'neverSent', shortItems: [], ownOrder: null });
    expect([answered, ended]).toEqual([['neverSent'], ['member']]);
  });

  it('ships the order with the number typed, and names what the shelf is short of', async () => {
    const { settle, rows, answered } = serviceOf({ short: ['1'] });

    const settled = await settle(HAS_IT);

    expect(settled).toEqual({ outcome: 'shipped', shortItems: ['Blue shawl'], ownOrder: null });
    expect(rows.get('5')).toMatchObject({ state: 'dispatched', trackingNumber: 'T-1' });
    expect(answered).toEqual(['carrierHasIt']);
  });

  it('does not call short what a count had left out because the carrier had it', async () => {
    const { settle } = serviceOf({ short: ['1'], countedOut: ['1'] });

    expect(await settle(HAS_IT)).toEqual({ outcome: 'shipped', shortItems: [], ownOrder: null });
  });

  it('uses the number that was found, whatever is typed', async () => {
    const { settle, rows } = serviceOf({ row: { foundNumber: 'T-found', neverSentAt: NOW, neverSentBy: 'member' } });

    await settle(HAS_IT);

    expect(rows.get('5')).toMatchObject({ state: 'dispatched', trackingNumber: 'T-found' });
  });

  it('only records the number while another parcel carries the order', async () => {
    const { settle, ended } = serviceOf({ parcels: [{ id: '6', reference: 'r2', state: 'dispatched' }] });

    expect(await settle(HAS_IT)).toEqual({ outcome: 'recorded', shortItems: [], ownOrder: null });
    expect(ended).toEqual(['not_adopted']);
  });

  it('names the order made for a parcel the first one cannot follow, and what was short, also inside a pack', async () => {
    const { settle, answered, ended } = serviceOf({ sentAgain: { kind: 'refused' }, sent: SENT });

    const settled = await settle(HAS_IT);

    const ownOrder = { id: MADE.codOrderId, orderNumber: MADE.orderNumber };
    expect(settled).toEqual({ outcome: 'ownOrder', shortItems: ['Mug'], ownOrder });
    expect([answered, ended]).toEqual([['carrierHasIt'], ['own_order']]);
  });

  it('tells who settles it again that the parcel has its own order', async () => {
    const { settle } = serviceOf({ sentAgain: { kind: 'refused' }, sent: SENT });
    await settle(HAS_IT);

    await expect(settle(HAS_IT)).rejects.toMatchObject({ code: C.PARCEL_ANSWERED, answer: 'ownOrder' });
  });

  it('still shows a found parcel whose order could not be made, reports why, and lets the next check make it', async () => {
    const found = { foundNumber: 'T-1', neverSentAt: NOW, neverSentBy: 'member', sentOrder: SENT } as const;
    const making = new TypeError('no stock level');
    const { settle, rows, ended } = serviceOf({ row: found, sentAgain: { kind: 'refused' }, sent: SENT, making });

    expect(await settle(HAS_IT)).toMatchObject({ outcome: 'ownOrderFailed' });

    expect(rows.get('5')).toMatchObject({ foundNumber: 'T-1', ownOrderId: null, neverSentAt: null });
    expect(ended).toEqual(['fault TypeError', 'not_adopted']);
  });

  it.each<[string, Given, Parameters<ReturnType<typeof serviceOf>['settle']>[0], string]>([
    ['without a number', {}, { answer: 'carrierHasIt' }, C.TRACKING_NUMBER_REQUIRED],
    [
      "without the carrier's own id where it is needed",
      { capabilities: { needsCarrierParcelId: true } },
      HAS_IT,
      C.CARRIER_PARCEL_ID_REQUIRED,
    ],
    [
      'with a number another live parcel has',
      { parcels: [{ id: '6', codOrderId: '1002', state: 'dispatched', trackingNumber: 'T-1' }] },
      HAS_IT,
      C.TRACKING_NUMBER_TAKEN,
    ],
    ['"never sent" for a found parcel', { row: { foundNumber: 'T-1' } }, { answer: 'neverSent' }, C.PARCEL_FOUND],
    ['a confirmed parcel', { row: { state: 'dispatched', trackingNumber: 'T-0' } }, HAS_IT, C.PARCEL_ANSWERED],
    [
      'a found parcel its order cannot follow',
      { row: { foundNumber: 'T-1' }, sentAgain: { kind: 'refused' } },
      HAS_IT,
      C.ORDER_CANNOT_FOLLOW,
    ],
    ["another order's parcel", { row: { codOrderId: '1002' } }, { answer: 'neverSent' }, C.PARCEL_NOT_FOUND],
    ['a member of another store', { caller: { ...CALLER, storeIds: ['12'] } }, HAS_IT, C.ORDER_NOT_FOUND],
    [
      'a member who sees assigned orders only, for another one',
      { caller: { ...CALLER, assigned: { storeIds: ['11'], administratorId: '4' } } },
      HAS_IT,
      C.ORDER_NOT_FOUND,
    ],
  ])('refuses %s, and says why', async (_name, given, request, code) => {
    const { settle, answered, ended } = serviceOf(given);

    await expect(settle(request)).rejects.toMatchObject({ code });
    expect([answered, ended]).toEqual([[], []]);
  });

  it('ships a parcel by both numbers where the carrier needs its own', async () => {
    const { settle, rows } = serviceOf({ capabilities: { needsCarrierParcelId: true } });

    await settle({ ...HAS_IT, carrierParcelId: 'M-7' });

    expect(rows.get('5')).toMatchObject({ trackingNumber: 'T-1', carrierParcelId: 'M-7' });
  });
});

describe('"never sent" said while cancelling the order', () => {
  it('settles each parcel, and reports it only when told that it is committed', async () => {
    const parcels = [{ id: '6', reference: 'r2', state: 'failed', callStartedAt: NOW }] as const;
    const { service, rows, answered, ended } = serviceOf({ parcels });

    const report = await service.settleWithCancel(SCOPE, ORDER_ID, ['5', '6']);

    expect(['5', '6'].map((id) => rows.get(id)?.neverSentBy)).toEqual(['member', 'member']);
    expect([answered, ended]).toEqual([['neverSent', 'neverSent'], []]);
    report?.();
    expect(ended).toEqual(['member', 'member']);
  });

  it.each<[string, Given]>([
    ['one that was found', { row: { foundNumber: 'T-1' } }],
    ['one that was answered for', { row: { neverSentAt: NOW, neverSentBy: 'member' } }],
    ["another order's", { row: { codOrderId: '1002' } }],
  ])('says so for %s', async (_name, given) => {
    const { service, ended } = serviceOf(given);

    expect(await service.settleWithCancel(SCOPE, ORDER_ID, ['5'])).toBeNull();
    expect(ended).toEqual([]);
  });
});
