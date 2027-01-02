import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FINANCE_KEYS_OF, type ParcelDoubtView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  answerBodyOf,
  answerTextsOf,
  byHandBodyOf,
  countKeyOf,
  doubtMessageIdOf,
  mayAllBeNeverSent,
  missingNumbersOf,
  moneyMessageIdOf,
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
  leadsTo: 'thisOrder',
  blockedBy: null,
  needsTrackingNumber: true,
  needsCarrierParcelId: false,
  countedSince: [],
};
const FOUND = { ...DOUBT, state: 'notAdopted', foundNumber: 'T-1', answers: ['carrierHasIt'] } as const;
const form = (trackingNumber: string, carrierParcelId = '') => ({ trackingNumber, carrierParcelId });

describe('the notice of a parcel nobody confirmed', () => {
  it.each<[string, ParcelDoubtView]>([
    ['carriers.doubt-unknown', DOUBT],
    ['carriers.doubt-found', FOUND],
    ['carriers.doubt-found-after-never', { ...FOUND, neverSentAt: DOUBT.sentAt }],
    ['carriers.doubt-found-not-followed', { ...FOUND, answers: [], leadsTo: null }],
    ['carriers.doubt-found-own-order', { ...FOUND, leadsTo: 'ownOrder' }],
    ['carriers.doubt-found-sibling-leaving', { ...FOUND, answers: [], leadsTo: null, blockedBy: 'siblingLeaving' }],
    ['carriers.doubt-found-product-deleted', { ...FOUND, answers: [], leadsTo: null, blockedBy: 'productDeleted' }],
  ])('reads %s', (id, doubt) => {
    expect(doubtMessageIdOf(doubt)).toBe(id);
  });

  it('says what the answer does: this order follows the parcel, or one is made for it', () => {
    const own = { ...DOUBT, leadsTo: 'ownOrder' } as const;

    expect(answerTextsOf(DOUBT, 'carrierHasIt').hint).toBe('carriers.doubt-has-it-hint');
    expect(answerTextsOf(own, 'carrierHasIt')).toMatchObject({
      ...{ label: 'carriers.doubt-has-it', hint: 'carriers.doubt-own-order-hint' },
    });
    expect(answerTextsOf({ ...own, state: 'notAdopted' }, 'carrierHasIt').label).toBe('carriers.doubt-make-order');
    expect(answerTextsOf(own, 'neverSent').hint).toBe('carriers.doubt-never-sent-hint');
  });

  it('names the order made for the parcel', () => {
    const ownOrder = { id: '2001', orderNumber: '#00000009' };

    const told = settledMessageOf({ outcome: 'ownOrder', shortItems: [], ownOrder });

    expect(told.id).toBe('carriers.doubt-toast-own-order');
    expect(told.values?.['number']).toContain('#00000009');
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
    expect(settledMessageOf({ outcome: 'shipped', shortItems: ['Mug', 'Shawl'], ownOrder: null })).toEqual({
      id: 'carriers.doubt-toast-shipped-short',
      values: { items: 'Mug, Shawl' },
    });
    const ownOrder = { id: '2001', orderNumber: '#00000009' };
    expect(settledMessageOf({ outcome: 'ownOrder', shortItems: ['Mug'], ownOrder })).toMatchObject({
      id: 'carriers.doubt-toast-own-order-short',
      values: { items: 'Mug' },
    });
    expect(settledMessageOf({ outcome: 'recorded', shortItems: [], ownOrder: null })).toEqual({
      id: 'carriers.doubt-toast-recorded',
    });
  });
});

describe('dealing with a parcel by hand', () => {
  const LOST = { ...FOUND, answers: ['handledByHand'], leadsTo: null, blockedBy: 'productDeleted' } as const;
  const SAID = { parcelId: '5', answer: 'handledByHand' } as const;

  it('needs to hear whether the goods came back, and sends a note only when there is one', () => {
    expect(byHandBodyOf(LOST, { goods: undefined, note: 'Lost', atCount: {} })).toBeNull();
    expect(byHandBodyOf(LOST, { goods: 'back', note: ' ', atCount: {} })).toEqual({ ...SAID, areGoodsBack: true });
    expect(byHandBodyOf(LOST, { goods: 'gone', note: ' Lost ', atCount: {} })).toEqual({
      ...{ ...SAID, areGoodsBack: false, note: 'Lost' },
    });
  });

  it('needs an answer for each product counted since, for that very count, and only when the goods came back', () => {
    const shirt = { variantId: '42', name: 'Shirt', countedAt: '2026-12-25T08:00:00.000Z' };
    const cap = { variantId: '43', name: 'Cap', countedAt: '2026-12-26T08:00:00.000Z' };
    const counted = { ...LOST, countedSince: [shirt, cap] };
    const older = countKeyOf({ ...cap, countedAt: shirt.countedAt });
    const back = { goods: 'back', note: '' } as const;
    const shirtWasBack = { [countKeyOf(shirt)]: 'wasBack' } as const;

    expect(byHandBodyOf(counted, { ...back, atCount: { ...shirtWasBack, [older]: 'wasBack' } })).toBeNull();
    expect(byHandBodyOf(counted, { ...back, atCount: { ...shirtWasBack, [countKeyOf(cap)]: 'backLater' } })).toEqual({
      ...{ ...SAID, areGoodsBack: true },
      wereBackAtCount: [
        { variantId: '42', countedAt: shirt.countedAt, wasBack: true },
        { variantId: '43', countedAt: cap.countedAt, wasBack: false },
      ],
    });
    expect(byHandBodyOf(counted, { ...back, goods: 'gone', atCount: {} })).toEqual({ ...SAID, areGoodsBack: false });
  });

  it('points to a wallet only who may add cash to one', () => {
    expect(moneyMessageIdOf(new Set([FINANCE_KEYS_OF.recordEntries]))).toBe('carriers.by-hand-money-add');
    expect(moneyMessageIdOf(new Set([FINANCE_KEYS_OF.viewWallets]))).toBe('carriers.by-hand-money-tell');
  });

  it.each(['ar', 'en'])('names the button of the wallets page as that page does (%s)', (language) => {
    const textOf = (plugin: string, id: string): string => {
      const path = resolve(__dirname, `../../../../${plugin}/dashboard/i18n/${language}.po`);
      return new RegExp(`msgid "${id}"\\nmsgstr "(.*)"`).exec(readFileSync(path, 'utf8'))?.[1] ?? '';
    };
    const button = textOf('finance', 'finance.add-cash');

    expect(button).not.toBe('');
    expect(textOf('carriers', 'carriers.by-hand-money-add')).toMatch(new RegExp(`[«“]${button}[»”]`));
  });
});

describe('the question before a cancel', () => {
  it('asks nothing about a found parcel the order cannot follow, and names it instead', () => {
    const lost = { ...FOUND, answers: ['handledByHand'], leadsTo: null } as const;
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
