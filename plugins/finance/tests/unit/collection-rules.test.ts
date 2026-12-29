import { describe, expect, it } from 'vitest';
import { cashOf, covered, type CoveredOrder, heldKeyOf, periodOf } from '../../domain/collections/coverage';
import { type DifferenceLine, differenceKindOf, explained } from '../../domain/collections/difference';
import { chargesOfOpening, chargesTaken } from '../../domain/collections/settled-charges';
import { ChargesOutOfRangeError, DifferenceUnexplainedError, HeldOrderWithoutEndError } from '../../domain/errors';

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
    ['the position on the day', [200, 0, 0], 500, 200],
    ['what later payments left of it', [500, -200, 0], 900, 300],
    ['nothing once more than it was paid', [500, -2_500, 0], 300, 0],
    ['never more than is still open', [300, 0, 0], 100, 100],
    ['none when nothing is open', [300, 0, 0], 0, 0],
    ['none when the open side turned round', [200, 0, 0], -100, 0],
    ['none when only later ones are open, whatever was paid', [0, -400, 350], 400, 0],
    ['what the carrier owed you on the day', [-350, 0, 0], -350, -350],
    ['what it did not pay back since', [-350, -400, 150], -600, -200],
    ['nothing once it paid back more', [-350, 0, 900], -100, 0],
    ['never past what it still owes', [-350, 0, 0], -100, -100],
  ] as const)('are %s', (_case, [position, paidDownSince, paidUpSince], open, settled) => {
    expect(chargesOfOpening({ position, paidDownSince, paidUpSince }, open)).toBe(settled);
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
  it('have their cash and their period, and an end with an id', () => {
    const held = [order('1', 2_000, '2026-12-12'), order('2', 5_000, '2026-12-03')];

    expect(held.map(covered)).toEqual(held);
    expect(() => covered({ ...order('3', 900), endId: null })).toThrow(HeldOrderWithoutEndError);
    expect(cashOf(held)).toBe(7_000);
    expect(periodOf(held)).toEqual({
      startDate: new Date('2026-12-03T10:00:00Z'),
      endDate: new Date('2026-12-12T10:00:00Z'),
    });
    expect(periodOf([])).toEqual({ startDate: null, endDate: null });
  });

  it('change the key, and so do the sum and the number of its charges', () => {
    const keys = [
      heldKeyOf('a', { amount: 0n, entryCount: 0 }),
      heldKeyOf('b', { amount: 0n, entryCount: 0 }),
      heldKeyOf('a', { amount: 200n, entryCount: 1 }),
      heldKeyOf('a', { amount: -200n, entryCount: 1 }),
      heldKeyOf('a', { amount: 200n, entryCount: 3 }),
    ];

    expect(new Set(keys).size).toBe(keys.length);
  });
});
