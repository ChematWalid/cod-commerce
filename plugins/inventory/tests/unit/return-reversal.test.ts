import { describe, expect, it } from 'vitest';
import { movementsOfReversal } from '../../domain/return-reversal';

const told = (movements: ReturnType<typeof movementsOfReversal>) =>
  movements.map(({ reason, bucket, direction, quantity }) => [reason, bucket, direction, quantity]);

describe('undoing what a return moved', () => {
  it('takes good units off the shelf, broken ones off damaged, and notes the missing ones', () => {
    const moved = { shelfMoved: 2, damagedMoved: 1, missingQty: 1 };

    expect(told(movementsOfReversal(moved, 5))).toEqual([
      ['return_reversed', 'shelf', 'out', 2],
      ['return_reversed', 'damaged', 'out', 1],
      ['return_reversed', 'carrier', 'none', 1],
    ]);
  });

  it('puts back on the shelf what the return had taken off it', () => {
    expect(told(movementsOfReversal({ shelfMoved: -1, damagedMoved: 1, missingQty: 0 }, 1))).toEqual([
      ['return_reversed', 'shelf', 'in', 1],
      ['return_reversed', 'damaged', 'out', 1],
    ]);
  });

  it('takes broken units that were put on the shelf since off the shelf', () => {
    expect(told(movementsOfReversal({ shelfMoved: 1, damagedMoved: 2, missingQty: 0 }, 1))).toEqual([
      ['return_reversed', 'shelf', 'out', 2],
      ['return_reversed', 'damaged', 'out', 1],
    ]);
  });
});
