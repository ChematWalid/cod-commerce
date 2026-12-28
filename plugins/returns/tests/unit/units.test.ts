import { RETURN_ERROR_CODES as C, type ReturnState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { allLeftOf, chosenOf, unitsLeftOf } from '../../domain/units';

/** Three units of variant 7 bought, one more of it as a gift, and two of variant 8. */
const PAID = { id: '101', productId: '3', variantId: '7', quantity: 3 };
const GIFT = { id: '102', productId: '3', variantId: '7', quantity: 1 };
const OTHER = { id: '103', productId: null, variantId: '8', quantity: 2 };
const ORDER = [PAID, GIFT, OTHER];

const aReturn = (state: ReturnState, ...items: [itemId: string, quantity: number][]) => ({
  state,
  items: items.map(([itemId, quantity]) => ({ itemId, quantity })),
});
const codeOf = (work: () => unknown): unknown => {
  try {
    return work();
  } catch (error: unknown) {
    return (error as { code: string }).code;
  }
};

describe('the units of an order no return holds yet (D5301)', () => {
  it.each<[string, ReturnType<typeof aReturn>[], [number, number, number]]>([
    ['no return', [], [3, 1, 2]],
    ['an open return of part of a line', [aReturn('open', ['101', 1])], [2, 1, 2]],
    ['a planned exchange', [aReturn('planned', ['101', 3], ['103', 1])], [0, 1, 1]],
    ['a processed return, whatever was missing', [aReturn('processed', ['103', 2])], [3, 1, 0]],
    ['a void return', [aReturn('void', ['101', 3])], [3, 1, 2]],
    ['a processed return that was undone', [aReturn('reversed', ['101', 3])], [3, 1, 2]],
    ['two returns of one line', [aReturn('processed', ['101', 1]), aReturn('open', ['101', 2])], [0, 1, 2]],
    ['the gift line beside the paid one', [aReturn('open', ['102', 1])], [3, 0, 2]],
  ])('counts them after %s', (_case, returns, left) => {
    expect([...unitsLeftOf(ORDER, returns)]).toEqual(ORDER.map(({ id }, at) => [id, left[at]]));
  });

  it('takes what is chosen, line by line, a gift line apart from the paid line of its variant', () => {
    // Arrange
    const left = unitsLeftOf(ORDER, []);

    // Act
    const expected = chosenOf(ORDER, left, [
      { itemId: '102', quantity: 1 },
      { itemId: '101', quantity: 2 },
    ]);

    // Assert
    expect(expected).toEqual([
      { itemId: '102', productId: '3', variantId: '7', quantity: 1 },
      { itemId: '101', productId: '3', variantId: '7', quantity: 2 },
    ]);
  });

  it.each([
    ['nothing', []],
    ['more than are left', [{ itemId: '101', quantity: 3 }]],
    ['a line with none left', [{ itemId: '103', quantity: 1 }]],
    ["another order's line", [{ itemId: '999', quantity: 1 }]],
    [
      'one good line and one bad',
      [
        { itemId: '102', quantity: 1 },
        { itemId: '101', quantity: 3 },
      ],
    ],
  ])('refuses %s', (_case, chosen) => {
    // Arrange
    const left = unitsLeftOf(ORDER, [aReturn('processed', ['101', 1], ['103', 2])]);

    // Act
    const code = codeOf(() => chosenOf(ORDER, left, chosen));

    // Assert
    expect(code).toBe(C.UNITS_EXCEEDED);
  });

  it('takes every unit left and no line without any', () => {
    // Act
    const items = allLeftOf(ORDER, unitsLeftOf(ORDER, [aReturn('processed', ['101', 1], ['103', 2])]));

    // Assert
    expect(items.map(({ itemId, quantity }) => [itemId, quantity])).toEqual([
      ['101', 2],
      ['102', 1],
    ]);
  });
});
