import { describe, expect, it } from 'vitest';
import { movementsOfReversal } from '../../domain/return-reversal';

const told = ({ movements }: ReturnType<typeof movementsOfReversal>) =>
  movements.map(({ reason, bucket, direction, quantity }) => [reason, bucket, direction, quantity]);
const moved = (shelfMoved: number, damagedMoved: number, missingQty = 0) => ({
  ...{ shelfMoved, damagedMoved, missingQty, shelfCounts: 4, damagedCounts: 7 },
});
const now = (damagedQty: number, { shelf = 4, damaged = 7, mended = 0 } = {}) => ({
  ...{ damagedQty, mendedSinceCount: mended, counts: { shelf, damaged } },
});

describe('undoing what a return moved', () => {
  it('takes good units off the shelf, broken ones off damaged, and notes the missing ones', () => {
    expect(told(movementsOfReversal(moved(2, 1, 1), now(5)))).toEqual([
      ['return_reversed', 'shelf', 'out', 2],
      ['return_reversed', 'damaged', 'out', 1],
      ['return_reversed', 'carrier', 'none', 1],
    ]);
  });

  it('puts back on the shelf what the return had taken off it', () => {
    expect(told(movementsOfReversal(moved(-1, 1), now(1)))).toEqual([
      ['return_reversed', 'shelf', 'in', 1],
      ['return_reversed', 'damaged', 'out', 1],
    ]);
  });

  it('takes broken units that were put on the shelf since off the shelf', () => {
    expect(told(movementsOfReversal(moved(1, 2), now(1, { mended: 1 })))).toEqual([
      ['return_reversed', 'shelf', 'out', 2],
      ['return_reversed', 'damaged', 'out', 1],
    ]);
  });

  it('takes them off a shelf that was counted before they were put there', () => {
    expect(told(movementsOfReversal(moved(0, 2), now(0, { shelf: 5, mended: 2 })))).toEqual([
      ['return_reversed', 'shelf', 'out', 2],
    ]);
  });

  it('leaves alone those a later count of the shelf took in, and says so', () => {
    expect(told(movementsOfReversal(moved(0, 2), now(0, { shelf: 5, mended: 0 })))).toEqual([
      ['return_reversed', 'shelf', 'none', 0],
    ]);
    expect(told(movementsOfReversal(moved(1, 2), now(0, { shelf: 5, mended: 1 })))).toEqual([
      ['return_reversed', 'shelf', 'out', 1],
      ['return_reversed', 'shelf', 'none', 0],
    ]);
  });

  it.each([
    [
      'the shelf',
      { shelf: 5 },
      [
        ['shelf', 'none', 0],
        ['damaged', 'out', 1],
      ],
    ],
    [
      'damaged',
      { damaged: 8 },
      [
        ['shelf', 'out', 2],
        ['damaged', 'none', 0],
      ],
    ],
    [
      'both',
      { shelf: 5, damaged: 8 },
      [
        ['shelf', 'none', 0],
        ['damaged', 'none', 0],
      ],
    ],
  ])('leaves %s alone once it was counted since, and says so', (_case, counts, expected) => {
    expect(told(movementsOfReversal(moved(2, 1), now(1, counts))).map(([, ...rest]) => rest)).toEqual(expected);
  });

  it('says nothing of a bucket the return had not moved', () => {
    expect(told(movementsOfReversal(moved(0, 0), now(0, { shelf: 5, damaged: 8 })))).toEqual([]);
  });
});
