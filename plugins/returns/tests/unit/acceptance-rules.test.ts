import { ACCEPTANCE_ERROR_CODES as A, type ReturnKind, type ReturnState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  type AcceptanceStanding,
  acceptanceBlockOf,
  asksOf,
  repeatsWhatStands,
  takesOnlyEverything,
  wantedOf,
} from '../../domain/acceptance-rules';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import { anOrder, NOW } from './corrected-returns-world';

const lineOf = (id: string, quantity: number, total: number, acceptedQuantity: number | null = null) => ({
  ...{ id, itemId: id, componentId: null, productId: '3', variantId: `v${id}`, quantity, total, acceptedQuantity },
  ...{ label: null, pack: null },
});
const kept = (itemId: string, quantity: number, componentId: string | null = null) => ({
  ...{ itemId, componentId, quantity },
});
const DELIVERED = { status: 'Delivered', deliveredAt: NOW } as const;
const CAME_BACK = { status: 'Returned', returnedAt: NOW } as const;
const TWO_PRODUCTS = { total: 5_000, shippingPrice: 500, items: [lineOf('1', 1, 2_000), lineOf('2', 1, 2_500)] };
const deal = (facts: Partial<ReturnedOrder> = {}): ReturnedOrder =>
  anOrder('5', { ...DELIVERED, ...TWO_PRODUCTS, ...facts });
const codeOf = (work: () => unknown): unknown => {
  try {
    return work();
  } catch (error: unknown) {
    return (error as { code: string }).code;
  }
};

describe('why what the buyer kept cannot be recorded (D6605)', () => {
  const past = (kind: ReturnKind, state: ReturnState) => ({ kind, state });
  const standing = (facts: Partial<AcceptanceStanding> = {}): AcceptanceStanding => ({
    ...{ order: deal(), returns: [], mayStillArrive: false, hasLiveExchange: false },
    ...facts,
  });

  it.each<[string, Partial<AcceptanceStanding>, string | null]>([
    ['nothing in the way', {}, null],
    ['an order marked delivered that had no parcel', { order: deal({ deliveredAt: null }) }, null],
    ['an order on its way', { order: deal({ status: 'Shipped', deliveredAt: null }) }, 'not-delivered'],
    ['a lost parcel', { order: deal({ status: 'Returned', deliveredAt: null, lostAt: NOW }) }, 'not-delivered'],
    [
      'an order moved to returned without a parcel',
      { order: deal({ status: 'Returned', deliveredAt: null }) },
      'not-delivered',
    ],
    ['a parcel that may still arrive', { mayStillArrive: true }, 'parcel-travelling'],
    ['a planned exchange', { returns: [past('exchange', 'planned')], hasLiveExchange: true }, 'exchanged'],
    ['an open return', { returns: [past('after-delivery', 'open')] }, 'in-progress'],
    ['an open return of a parcel said to be back', { returns: [past('undelivered', 'open')] }, 'in-progress'],
    ['a processed return of a failed exchange', { returns: [past('exchange', 'processed')] }, 'in-progress'],
    ['goods handed back before the cash was typed', { returns: [past('after-delivery', 'processed')] }, null],
    ['refused goods on their way back', { returns: [past('refused', 'open')] }, null],
    ['a return cancelled or undone', { returns: [past('undelivered', 'void'), past('exchange', 'reversed')] }, null],
    ['an order in a collection', { order: deal({ payoutState: 'withdrawn' }) }, 'collected'],
  ])('%s', (_case, facts, block) => {
    expect(acceptanceBlockOf(standing(facts))).toBe(block);
  });

  it.each<[string, Partial<AcceptanceStanding>, boolean]>([
    ['a first answer on a collected order', { order: deal({ payoutState: 'withdrawn' }) }, true],
    ['a first answer on a paid exchange', { order: deal({ payoutState: 'paid', exchangeCredit: 3_000 }) }, true],
    ['a correction', { order: deal({ payoutState: 'withdrawn', acceptanceId: '77' }) }, false],
    ['a parcel that came back', { order: deal({ ...CAME_BACK, deliveredAt: null, payoutState: 'paid' }) }, false],
    ['a parcel that may still arrive', { order: deal({ payoutState: 'paid' }), mayStillArrive: true }, false],
    ['an open return', { order: deal({ payoutState: 'paid' }), returns: [past('after-delivery', 'open')] }, false],
    ['an order in no collection', {}, false],
  ])('leaves "everything was kept and paid" open or not: %s (D6928)', (_case, facts, isOpen) => {
    expect(takesOnlyEverything(standing(facts))).toBe(isOpen);
  });

  it('asks only for cash once the parcel came back, whatever its own return is at (D6621)', () => {
    const order = deal({ ...CAME_BACK, deliveredAt: null });

    expect(asksOf(order)).toBe('cash-only');
    expect(acceptanceBlockOf(standing({ order, returns: [past('undelivered', 'open')] }))).toBeNull();
    expect(acceptanceBlockOf(standing({ order, mayStillArrive: true }))).toBe('parcel-travelling');
    expect(acceptanceBlockOf(standing({ order: { ...order, payoutState: 'paid' } }))).toBe('collected');
  });
});

describe('what staff say the buyer kept (D6603, D6604)', () => {
  it('stands as the kept units and the cash the courier took', () => {
    const wanted = wantedOf(deal(), { kept: [kept('1', 1), kept('2', 0)], cash: 2_500 });

    expect(wanted).toMatchObject({ acceptedTotal: 2_500, returnedCash: null });
    expect([...wanted.kept]).toEqual([
      ['1', 1],
      ['2', 0],
    ]);
  });

  it('takes no cash as an answer', () => {
    expect(wantedOf(deal(), { kept: [kept('1', 1), kept('2', 0)], cash: 0 }).acceptedTotal).toBe(0);
  });

  it('is an ordinary delivered order when everything was kept and paid, an exchange without typed cash', () => {
    const everything = [kept('1', 1), kept('2', 1)];
    const whole = { acceptedTotal: null, returnedCash: null, keptEverything: true };

    expect(wantedOf(deal(), { kept: everything, cash: 5_000 })).toMatchObject(whole);
    expect(wantedOf(deal({ exchangeCredit: 3_000 }), { kept: everything })).toMatchObject(whole);
  });

  it('works out the worth of an exchange, which nobody types', () => {
    const exchange = deal({ exchangeCredit: 3_000 });

    expect(wantedOf(exchange, { kept: [kept('1', 1), kept('2', 0)] }).acceptedTotal).toBe(2_500);
    expect(codeOf(() => wantedOf(exchange, { kept: [kept('1', 1), kept('2', 0)], cash: 2_500 }))).toBe(A.CASH);
  });

  it.each([
    ['everything for less than the total', [kept('1', 1), kept('2', 1)], 4_999, A.EVERYTHING],
    ['everything without its cash', [kept('1', 1), kept('2', 1)], undefined, A.EVERYTHING],
    ['nothing', [kept('1', 0), kept('2', 0)], 0, A.NOTHING],
    ['a product left out', [kept('1', 1)], 2_500, A.UNITS],
    ['more than was ordered', [kept('1', 2), kept('2', 0)], 2_500, A.UNITS],
    ["another order's product", [kept('1', 1), kept('9', 0)], 2_500, A.UNITS],
    ['a product under the wrong pack', [kept('1', 1), kept('8', 0, '2')], 2_500, A.UNITS],
    ['no cash', [kept('1', 1), kept('2', 0)], undefined, A.CASH],
    ['more cash than the total', [kept('1', 1), kept('2', 0)], 5_001, A.CASH],
  ])('refuses %s', (_case, units, cash, code) => {
    expect(codeOf(() => wantedOf(deal(), { kept: units, cash }))).toBe(code);
  });

  it.each([
    ['the cash', [], 500, { acceptedTotal: null, returnedCash: 500, keptEverything: false, kept: new Map() }],
    ['nothing paid', [], 0, { acceptedTotal: null, returnedCash: 0, keptEverything: false, kept: new Map() }],
    ['no amount', [], undefined, A.CASH],
    ['more than the total', [], 5_001, A.CASH],
    ['units nobody kept', [kept('1', 1), kept('2', 0)], 500, A.UNITS],
  ])('of a parcel that came back takes or refuses %s', (_case, units, cash, answer) => {
    const order = deal({ ...CAME_BACK, deliveredAt: null });

    expect(codeOf(() => wantedOf(order, { kept: units, cash }))).toEqual(answer);
  });
});

describe('the same request sent twice (D6607)', () => {
  const standing = deal({
    acceptanceId: '77',
    acceptedTotal: 2_500,
    items: [lineOf('1', 1, 2_000), lineOf('2', 1, 2_500, 0)],
  });
  const typed = [kept('1', 1), kept('2', 0)];

  it('is known by the units and the cash', () => {
    expect(repeatsWhatStands(standing, { kept: typed, cash: 2_500 })).toBe(true);
    expect(repeatsWhatStands(standing, { kept: typed, cash: 2_400 })).toBe(false);
    expect(repeatsWhatStands(standing, { kept: [kept('1', 0), kept('2', 1)], cash: 2_500 })).toBe(false);
    expect(repeatsWhatStands({ ...standing, acceptanceId: null }, { kept: typed, cash: 2_500 })).toBe(false);
  });

  it('is known where everything was kept', () => {
    const whole = deal({ acceptanceId: '77' });
    const everything = [kept('1', 1), kept('2', 1)];

    expect(repeatsWhatStands(whole, { kept: everything, cash: 5_000 })).toBe(true);
    expect(repeatsWhatStands(whole, { kept: typed, cash: 2_500 })).toBe(false);
    expect(repeatsWhatStands({ ...whole, acceptanceId: null }, { kept: everything, cash: 5_000 })).toBe(false);
  });

  it('is known on an exchange without any cash, and on a parcel that came back by its cash', () => {
    const cameBack = deal({ ...CAME_BACK, deliveredAt: null, acceptanceId: '78', returnedCash: 500 });

    expect(repeatsWhatStands({ ...standing, exchangeCredit: 3_000 }, { kept: typed })).toBe(true);
    expect(repeatsWhatStands(cameBack, { kept: [], cash: 500 })).toBe(true);
    expect(repeatsWhatStands(cameBack, { kept: [], cash: 400 })).toBe(false);
    expect(repeatsWhatStands({ ...cameBack, returnedCash: 0 }, { kept: [], cash: 0 })).toBe(true);
    expect(repeatsWhatStands({ ...cameBack, exchangeCredit: 3_000 }, { kept: [], cash: 500 })).toBe(true);
  });
});
