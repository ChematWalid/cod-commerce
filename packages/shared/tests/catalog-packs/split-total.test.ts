import { describe, expect, it } from 'vitest';
import { splitTotal } from '../../src/index';

const INT_MAX = 2_147_483_647;

describe('splitTotal (D2205, D2243, D6706)', () => {
  it.each([
    ['by the weights', 2_400, [2_000, 1_000], [1_600, 800]],
    ['what rounding leaves goes to the first', 100, [1, 1, 1], [34, 33, 33]],
    ['a free part gets nothing', 500, [1_000, 0], [500, 0]],
    ['all to the first when every part is free', 500, [0, 0], [500, 0]],
    ['nothing to split', 0, [2_000, 1_000], [0, 0]],
  ])('splits a total %s', (_name, total, weights, shares) => {
    expect(splitTotal(total, weights)).toEqual(shares);
  });

  it('rounds each share down and adds up, whatever the number of units', () => {
    for (let units = 1; units <= 99; units += 1) {
      const total = 3_697 * units;

      const [first = 0, second = 0] = splitTotal(total, [1_333, 2_777]);

      expect(second).toBe(Number((BigInt(total) * 2_777n) / 4_110n));
      expect(first + second).toBe(total);
    }
  });

  it('stays exact past 2^31, where a product of doubles would not', () => {
    const total = INT_MAX * 99;

    const [first = 0, second = 0] = splitTotal(total, [INT_MAX, INT_MAX - 1]);

    expect(BigInt(second)).toBe((BigInt(total) * BigInt(INT_MAX - 1)) / BigInt(2 * INT_MAX - 1));
    expect(first + second).toBe(total);
  });
});
