import { RETURN_ERROR_CODES as C, type ReturnState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { allLeftOf, chosenOf, unitsLeftOf } from '../../domain/units';

const lineOf = (id: string, productId: string | null, variantId: string, quantity: number) => ({
  ...{ id, itemId: id, componentId: null, productId, variantId, quantity },
});
const packedOf = (id: string, itemId: string, variantId: string, quantity: number) => ({
  ...{ id, itemId, componentId: id, productId: '3', variantId, quantity },
});

/** Three units of variant 7 bought, one more of it as a gift, and two of variant 8. */
const PAID = lineOf('101', '3', '7', 3);
const GIFT = lineOf('102', '3', '7', 1);
const OTHER = lineOf('103', null, '8', 2);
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

  it('leaves only the kept units while the refused ones are held by a return of their own (D6610)', () => {
    const left = unitsLeftOf(ORDER, [aReturn('open', ['101', 1], ['103', 2])]);

    expect(allLeftOf(ORDER, left).map(({ itemId, quantity }) => [itemId, quantity])).toEqual([
      ['101', 2],
      ['102', 1],
    ]);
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
      { itemId: '102', componentId: null, productId: '3', variantId: '7', quantity: 1 },
      { itemId: '101', componentId: null, productId: '3', variantId: '7', quantity: 2 },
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

describe('the units of the products in a pack (D6719)', () => {
  const SHIRT = packedOf('501', '201', '7', 2);
  const CAP = packedOf('502', '201', '9', 2);
  const SAME_SHIRT_IN_ANOTHER_PACK = packedOf('503', '202', '7', 1);
  const SAME_SHIRT_ALONE = lineOf('203', '3', '7', 1);
  const WITH_PACKS = [SHIRT, CAP, SAME_SHIRT_IN_ANOTHER_PACK, SAME_SHIRT_ALONE];
  const held = (itemId: string, componentId: string | null, quantity: number, state: ReturnState = 'processed') => ({
    state,
    items: [{ itemId, componentId, quantity }],
  });

  it('are counted by product and pack, apart from the same product elsewhere in the order', () => {
    const returns = [held('201', '501', 1), held('203', null, 1), held('201', '502', 2, 'void')];

    expect([...unitsLeftOf(WITH_PACKS, returns).values()]).toEqual([1, 2, 1, 0]);
  });

  it('are taken one product at a time, then the rest', () => {
    const cap = chosenOf(WITH_PACKS, unitsLeftOf(WITH_PACKS, []), [{ itemId: '201', componentId: '502', quantity: 2 }]);
    const left = unitsLeftOf(WITH_PACKS, [{ state: 'processed', items: cap }]);

    expect(cap).toEqual([{ itemId: '201', componentId: '502', productId: '3', variantId: '9', quantity: 2 }]);
    expect(
      allLeftOf(WITH_PACKS, left).map(({ itemId, componentId, quantity }) => [itemId, componentId, quantity]),
    ).toEqual([
      ['201', '501', 2],
      ['202', '503', 1],
      ['203', null, 1],
    ]);
  });

  it.each([
    ['the pack named without a product', { itemId: '201', quantity: 1 }, C.PACK_PRODUCT_REQUIRED],
    ['the pack named with no product', { itemId: '201', componentId: null, quantity: 1 }, C.PACK_PRODUCT_REQUIRED],
    ['a product named under another line', { itemId: '202', componentId: '501', quantity: 1 }, C.UNITS_EXCEEDED],
    ['a product under a line that is no pack', { itemId: '203', componentId: '501', quantity: 1 }, C.UNITS_EXCEEDED],
    ["a product of another order's pack", { itemId: '201', componentId: '999', quantity: 1 }, C.UNITS_EXCEEDED],
    ['a product named as if it were a line', { itemId: '501', quantity: 1 }, C.UNITS_EXCEEDED],
    ['more of a product than the packs hold', { itemId: '201', componentId: '501', quantity: 3 }, C.UNITS_EXCEEDED],
  ])('refuses %s', (_case, chosen, code) => {
    expect(codeOf(() => chosenOf(WITH_PACKS, unitsLeftOf(WITH_PACKS, []), [chosen]))).toBe(code);
  });

  it('are the whole pack for an order whose products were never recorded', () => {
    const before = [lineOf('301', '30', '70', 2)];

    expect(chosenOf(before, unitsLeftOf(before, []), [{ itemId: '301', quantity: 1 }])).toEqual([
      { itemId: '301', componentId: null, productId: '30', variantId: '70', quantity: 1 },
    ]);
  });
});
