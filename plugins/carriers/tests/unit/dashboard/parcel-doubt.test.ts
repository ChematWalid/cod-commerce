import type { ParcelDoubtView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  answerBodyOf,
  doubtMessageIdOf,
  mayAllBeNeverSent,
  missingNumbersOf,
  settledMessageOf,
  unansweredOf,
  unfollowedOf,
} from '../../../dashboard/model/parcel-doubt';

const DOUBT: ParcelDoubtView = {
  parcelId: '5',
  state: 'inDoubt',
  agent: { id: '9', name: 'Main', system: 'noest' },
  sentAt: '2026-12-22T10:00:00Z',
  foundNumber: null,
  neverSentAt: null,
  isCarrierStillAsked: true,
  answers: ['neverSent', 'carrierHasIt'],
  needsTrackingNumber: true,
  needsCarrierParcelId: false,
};
const FOUND = { ...DOUBT, state: 'notAdopted', foundNumber: 'T-1', answers: ['carrierHasIt'] } as const;
const form = (trackingNumber: string, carrierParcelId = '') => ({ trackingNumber, carrierParcelId });

describe('the notice of a parcel nobody confirmed', () => {
  it.each<[string, ParcelDoubtView]>([
    ['carriers.doubt-unknown', DOUBT],
    ['carriers.doubt-found', FOUND],
    ['carriers.doubt-found-after-never', { ...FOUND, neverSentAt: DOUBT.sentAt }],
    ['carriers.doubt-found-not-followed', { ...FOUND, answers: [] }],
  ])('reads %s', (id, doubt) => {
    expect(doubtMessageIdOf(doubt)).toBe(id);
  });

  it('asks for the numbers the answer needs, and sends only those', () => {
    const both = { ...DOUBT, needsCarrierParcelId: true };

    expect(missingNumbersOf(both, form(' '))).toEqual(['trackingNumber', 'carrierParcelId']);
    expect(missingNumbersOf(both, form('T-1', 'M-7'))).toEqual([]);
    expect(answerBodyOf(both, 'carrierHasIt', form(' T-1 ', 'M-7'))).toEqual({
      ...{ parcelId: '5', answer: 'carrierHasIt' },
      ...{ trackingNumber: 'T-1', carrierParcelId: 'M-7' },
    });
    expect(answerBodyOf({ ...FOUND, needsTrackingNumber: false }, 'carrierHasIt', form('typed'))).toEqual({
      parcelId: '5',
      answer: 'carrierHasIt',
    });
    expect(answerBodyOf(DOUBT, 'neverSent', form('typed'))).toEqual({ parcelId: '5', answer: 'neverSent' });
  });

  it('names what the shelf was short of', () => {
    expect(settledMessageOf({ outcome: 'shipped', shortItems: ['Mug', 'Shawl'] })).toEqual({
      id: 'carriers.doubt-toast-shipped-short',
      values: { items: 'Mug, Shawl' },
    });
    expect(settledMessageOf({ outcome: 'recorded', shortItems: [] })).toEqual({ id: 'carriers.doubt-toast-recorded' });
  });
});

describe('the question before a cancel', () => {
  it('asks nothing about a found parcel the order cannot follow, and names it instead', () => {
    const lost = { ...FOUND, answers: [] };
    const saidNeverSent = { ...lost, parcelId: '6', neverSentAt: DOUBT.sentAt };

    expect(unansweredOf([DOUBT, lost, saidNeverSent])).toEqual([DOUBT]);
    expect(unfollowedOf([DOUBT, FOUND, lost, saidNeverSent])).toEqual([lost, saidNeverSent]);
  });

  it('asks only about parcels nobody answered for', () => {
    const answered = { ...DOUBT, parcelId: '6', neverSentAt: DOUBT.sentAt };

    expect(unansweredOf([DOUBT, answered, FOUND])).toEqual([DOUBT, FOUND]);
  });

  it('offers "never sent" only when it can be true of every one of them', () => {
    expect(mayAllBeNeverSent([DOUBT, { ...DOUBT, parcelId: '6' }])).toBe(true);
    expect(mayAllBeNeverSent([DOUBT, FOUND])).toBe(false);
  });
});
