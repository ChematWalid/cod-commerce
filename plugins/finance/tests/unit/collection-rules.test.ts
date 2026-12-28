import { describe, expect, it } from 'vitest';
import { cashOf, coveredAmong, type CoveredOrder, heldKeyOf, periodOf } from '../../domain/collections/coverage';
import { type DifferenceLine, differenceKindOf, explained } from '../../domain/collections/difference';
import { chargesBefore, chargesTaken } from '../../domain/collections/settled-charges';
import { ChargesOutOfRangeError, DifferenceUnexplainedError } from '../../domain/errors';

const order = (id: string, amount: number, day = '2026-12-10'): CoveredOrder => ({
  ...{ id, amount, storeId: '5', orderNumber: null, endId: `9${id}`, endedAt: new Date(`${day}T10:00:00Z`) },
});
const COVERED = [order('1', 2_000), order('2', 5_000)];

describe('the charges a payout settles (D6315)', () => {
  it.each([
    ['all that is open', 200, 7_000, 200],
    ['at most the cash covered', 300, 100, 100],
    ['nothing when nothing is open', 0, 7_000, 0],
    ['nothing of what you owe when no cash is covered', 200, 0, 0],
    ['all the carrier owes you, with cash covered', -350, 7_000, -350],
    ['all the carrier owes you, with none covered', -350, 0, -350],
  ])('are by default %s', (_case, open, covered, taken) => {
    expect(chargesTaken({ open, covered })).toBe(taken);
  });

  it.each([
    [200, 7_000, 0],
    [200, 7_000, 150],
    [200, 7_000, 200],
    [-350, 7_000, 0],
    [-350, 0, -100],
  ])('may be any part: open %i, covered %i, asked %i', (open, covered, asked) => {
    expect(chargesTaken({ open, covered, asked })).toBe(asked);
  });

  it.each([
    ['more than is open', 200, 7_000, 201],
    ['more than is covered', 300, 100, 101],
    ['on the other side of 0', 200, 7_000, -1],
    ['on the other side of 0, when the carrier owes you', -350, 7_000, 1],
    ['more than the carrier owes you', -350, 7_000, -351],
    ['some when nothing is open', 0, 7_000, 1],
  ])('are refused %s', (_case, open, covered, asked) => {
    expect(() => chargesTaken({ open, covered, asked })).toThrow(ChargesOutOfRangeError);
  });
});

describe('the charges an opening balance settles (D6318)', () => {
  it.each([
    ['those made before the day', 200, 500, 200],
    ['never more than is still open', 300, 100, 100],
    ['none once they are paid', 300, 0, 0],
    ['none when only later ones are open', 0, 400, 0],
    ['what the carrier owed you before', -350, -350, -350],
    ['never past 0 from below', -350, -100, -100],
    ['none when the open side turned round', 200, -100, 0],
  ])('are %s', (_case, madeBefore, open, settled) => {
    expect(chargesBefore(madeBefore, open)).toBe(settled);
  });
});

describe('the lines of a difference (D6314)', () => {
  const taken = (lines: readonly DifferenceLine[], difference: number) => explained(lines, difference, COVERED);

  it('explain it when they add up to it', () => {
    const lines = [
      { category: 'delivery-fees', amount: -1_150 },
      { category: 'other', amount: -1_000 },
    ] as const;

    expect(taken(lines, -2_150)).toEqual({ lines, unpaidOrderIds: new Set() });
    expect(taken([], 0)).toEqual({ lines: [], unpaidOrderIds: new Set() });
  });

  it('name the parcels that were not paid, by exactly their cash', () => {
    const line = { category: 'missing-parcels', amount: -2_000, orderIds: ['1'] } as const;

    expect(taken([line], -2_000)).toEqual({
      lines: [{ category: 'missing-parcels', amount: -2_000 }],
      unpaidOrderIds: new Set(['1']),
    });
  });

  it.each<[string, readonly DifferenceLine[], number]>([
    ['no line', [], -100],
    ['lines that do not add up', [{ category: 'other', amount: -100 }], -200],
    ['a fee that brings money', [{ category: 'delivery-fees', amount: 100 }], 100],
    ['money from before that is missing', [{ category: 'before-tracking', amount: -100 }], -100],
    [
      'one category twice',
      [
        { category: 'other', amount: -100 },
        { category: 'other', amount: -100 },
      ],
      -200,
    ],
    ['missing parcels without their names', [{ category: 'missing-parcels', amount: -2_000 }], -2_000],
    ['a parcel that is not covered', [{ category: 'missing-parcels', amount: -2_000, orderIds: ['3'] }], -2_000],
    ['a covered and a foreign parcel', [{ category: 'missing-parcels', amount: -2_000, orderIds: ['1', '3'] }], -2_000],
    ['another amount than their cash', [{ category: 'missing-parcels', amount: -1_500, orderIds: ['1'] }], -1_500],
    ['parcels named by another category', [{ category: 'other', amount: -2_000, orderIds: ['1'] }], -2_000],
  ])('are refused with %s', (_case, lines, difference) => {
    expect(() => taken(lines, difference)).toThrow(DifferenceUnexplainedError);
  });

  it('are told as one kind, mixed or none', () => {
    const [fees, other] = [
      { category: 'delivery-fees', amount: -1 },
      { category: 'other', amount: -1 },
    ] as const;

    expect([differenceKindOf([]), differenceKindOf([fees]), differenceKindOf([fees, other])]).toEqual([
      ...[null, 'delivery-fees', 'mixed'],
    ]);
  });
});

describe('the orders a payout covers', () => {
  it('are those included whose end is known, with their cash and period', () => {
    const held = [
      order('1', 2_000, '2026-12-12'),
      order('2', 5_000, '2026-12-03'),
      { ...order('3', 900), endId: null },
    ];

    const covered = coveredAmong(held, () => true);

    expect(covered.map(({ id }) => id)).toEqual(['1', '2']);
    expect(coveredAmong(held, ({ id }) => id !== '1').map(({ id }) => id)).toEqual(['2']);
    expect(cashOf(covered)).toBe(7_000);
    expect(periodOf(covered)).toEqual({
      startDate: new Date('2026-12-03T10:00:00Z'),
      endDate: new Date('2026-12-12T10:00:00Z'),
    });
    expect(periodOf([])).toEqual({ startDate: null, endDate: null });
  });

  it('and the open charges both change the key', () => {
    expect(new Set([heldKeyOf('a', 0n), heldKeyOf('a', 200n), heldKeyOf('a', -200n), heldKeyOf('b', 0n)]).size).toBe(4);
  });
});
