import { describe, expect, it } from 'vitest';
import { heldFingerprintOf } from '../../domain/held-cash';

const HELD = [
  { id: '10', amount: 2_000 },
  { id: '11', amount: 3_500 },
];

describe('the fingerprint of the orders a carrier holds cash for (D6310)', () => {
  it('is the same for the same orders and cash', () => {
    expect(heldFingerprintOf(HELD)).toBe(heldFingerprintOf([...HELD]));
  });

  it.each([
    ['one order swapped for another of the same cash', [{ id: '9', amount: 2_000 }, HELD[1]]],
    ['the cash of one order changed', [{ id: '10', amount: 1_500 }, HELD[1]]],
    ['one order less', [HELD[1]]],
    ['nothing held', []],
  ])('differs with %s', (_case, held) => {
    expect(heldFingerprintOf(held as typeof HELD)).not.toBe(heldFingerprintOf(HELD));
  });
});
