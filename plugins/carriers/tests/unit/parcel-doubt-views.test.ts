import { describe, expect, it } from 'vitest';
import { TAKEOVER_WINDOW_MS } from '../../domain/constants';
import { SCOPE } from './accounts-world';
import { type Given, ORDER_ID, serviceOf } from './settle-doubt-world';
import { NOW, SENT } from './settlement-world';

describe('what a member sees of the parcels nobody confirmed', () => {
  const seen = async (given: Given) => (await serviceOf(given).service.doubts(null, ORDER_ID))[0];

  it('offers both answers for one in doubt, and says whether the carrier is still asked', async () => {
    const [asked, over, cannot] = [
      await seen({ kind: 'finds' }),
      await seen({ kind: 'finds', row: { stateAt: new Date(NOW.getTime() - TAKEOVER_WINDOW_MS) } }),
      await seen({ kind: 'neither' }),
    ];

    expect(asked).toMatchObject({
      state: 'inDoubt',
      answers: ['neverSent', 'carrierHasIt'],
      needsTrackingNumber: true,
    });
    expect([asked, over, cannot].map((view) => view?.isCarrierStillAsked)).toEqual([true, false, false]);
  });

  it.each<[string, Given, readonly string[]]>([
    ['that the order can follow', {}, ['carrierHasIt']],
    ['of an order that changed', { stillHeld: false }, ['handledByHand']],
    ['beside a live parcel', { parcels: [{ id: '6', reference: 'r2', state: 'dispatched' }] }, ['handledByHand']],
    ['beside a parcel that is leaving', { parcels: [{ id: '6', reference: 'r2', state: 'dispatching' }] }, []],
    ['whose order changed, when one can be made for it', { stillHeld: false, sent: SENT }, ['carrierHasIt']],
  ])('offers the answer that fits a found parcel %s', async (_name, given, answers) => {
    const view = await seen({ ...given, row: { foundNumber: 'T-1' } });

    expect(view).toMatchObject({ state: 'notAdopted', foundNumber: 'T-1', answers, needsTrackingNumber: false });
  });
});

describe('what "the carrier has it" leads to', () => {
  const FOLLOWS = { leadsTo: 'thisOrder', blockedBy: null };
  const CHANGED = { stillHeld: false, sent: SENT } as const;

  it.each<[string, Given, object]>([
    ['this order while it can follow', { sent: SENT }, FOLLOWS],
    ['this order when it was marked as shipped by hand', { ...CHANGED, leftByHand: true }, FOLLOWS],
    ['an order of its own once it changed', { stillHeld: false, sent: SENT }, { leadsTo: 'ownOrder', blockedBy: null }],
    [
      'nothing yet while another parcel is being sent',
      { ...CHANGED, parcels: [{ id: '6', reference: 'r2', state: 'dispatching' }] },
      { leadsTo: null, blockedBy: 'siblingLeaving' },
    ],
    [
      'nothing once a product is deleted',
      { stillHeld: false, sent: SENT, productDeleted: true },
      { leadsTo: null, blockedBy: 'productDeleted' },
    ],
  ])('is %s', async (_name, given, expected) => {
    const [view] = await serviceOf({ ...given, row: { foundNumber: 'T-1' } }).service.doubts(null, ORDER_ID);

    expect(view).toMatchObject(expected);
  });
});

describe('whether an answer is still awaited', () => {
  const FOUND = { foundNumber: 'T-1' } as const;

  it.each<[string, Given, boolean]>([
    ['a parcel nobody confirmed', {}, true],
    ['a found parcel the order can follow', { row: FOUND }, true],
    ['a found parcel of an order that changed', { row: FOUND, stillHeld: false }, false],
    ['a found parcel said never sent before', { row: { ...FOUND, neverSentAt: NOW, neverSentBy: 'member' } }, false],
    ['a parcel said never sent', { row: { neverSentAt: NOW, neverSentBy: 'member' } }, false],
  ])('is right for %s, and what the member is offered agrees', async (_name, given, isAwaited) => {
    const { service } = serviceOf(given);

    const offered = await service.doubts(null, ORDER_ID);

    expect(await service.awaitsAnswer(SCOPE, ORDER_ID)).toBe(isAwaited);
    const isOffered = offered.some(
      ({ neverSentAt, answers }) => neverSentAt === null && answers.some((answer) => answer !== 'handledByHand'),
    );
    expect(isOffered).toBe(isAwaited);
  });
});
