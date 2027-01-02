import { describe, expect, it } from 'vitest';
import type { DueStanding } from '../../domain/dues/due';
import { refundStandingAmong } from '../../domain/dues/refund-standing';

const refund = (amount: number, paid = 0): DueStanding => {
  const left = amount - paid;
  const state = left > 0 ? 'owed' : left < 0 ? 'overpaid' : 'settled';
  return { state, amount, paid, left, toReview: false };
};

describe('what is left of a refund once the other refunds of its order are counted (D6346)', () => {
  it.each([
    [
      'nothing was given too much',
      refund(2_000),
      [refund(500)],
      { state: 'owed', left: 2_000, heldElsewhere: 0, leftForOrder: 2_500 },
    ],
    [
      'as much was given on another',
      refund(2_000),
      [refund(0, 2_000)],
      { state: 'settled', left: 0, heldElsewhere: 2_000, leftForOrder: 0 },
    ],
    [
      'less was given on another',
      refund(3_000),
      [refund(0, 2_000)],
      { state: 'owed', left: 1_000, heldElsewhere: 2_000, leftForOrder: 1_000 },
    ],
    [
      'more was given on two others',
      refund(1_000),
      [refund(0, 800), refund(0, 700)],
      { state: 'settled', left: 0, heldElsewhere: 1_500, leftForOrder: -500 },
    ],
    [
      'it was paid in part itself',
      refund(3_000, 500),
      [refund(0, 2_000)],
      { state: 'owed', left: 500, heldElsewhere: 2_000, leftForOrder: 500 },
    ],
    [
      'a third one takes the same money in',
      refund(2_000),
      [refund(1_000), refund(0, 2_000)],
      { state: 'owed', left: 1_000, heldElsewhere: 2_000, leftForOrder: 1_000 },
    ],
    [
      'another is paid in full',
      refund(2_000),
      [refund(700, 700)],
      { state: 'owed', left: 2_000, heldElsewhere: 0, leftForOrder: null },
    ],
  ] as const)('when %s', (_case, own, others, expected) => {
    expect(refundStandingAmong(own, others)).toEqual({ ...own, ...expected });
  });

  it.each([
    ['no other is open', refund(0, 2_000), [refund(500, 500)], null],
    ['another is owed as much', refund(0, 2_000), [refund(2_000)], 0],
    ['another is owed less', refund(0, 2_000), [refund(500)], -1_500],
    ['another is owed more', refund(0, 2_000), [refund(3_000)], 1_000],
  ])('keeps what was paid too much, and tells what is left for the order, when %s', (_case, own, others, inAll) => {
    expect(refundStandingAmong(own, others)).toEqual({ ...own, heldElsewhere: 0, leftForOrder: inAll });
  });

  it('tells the same amount to get back on each of two paid too much, never one per row', () => {
    const [first, second, third] = [refund(0, 2_000), refund(0, 1_000), refund(2_000)];

    expect(refundStandingAmong(first, [second, third]).leftForOrder).toBe(-1_000);
    expect(refundStandingAmong(second, [first, third]).leftForOrder).toBe(-1_000);
  });
});
