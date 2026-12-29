import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { splitOf, totalsOf, wholeOf } from '../../domain/split';
import { allLeftOf, unitsLeftOf } from '../../domain/units';

const units = (variantId: string, quantity: number, productId: string | null = '3') => ({
  productId,
  variantId,
  quantity,
});
const arrived = (variantId: string, totalQuantity: number, damageQuantity: number, productId?: string | null) => ({
  variantId,
  totalQuantity,
  damageQuantity,
  ...(productId === undefined ? {} : { productId }),
});
const line = (variantId: string, [restockQty, damagedQty, missingQty]: number[], productId: string | null = '3') => ({
  ...{ productId, variantId, restockQty, damagedQty, missingQty },
});
const codeOf = (work: () => unknown): unknown => {
  try {
    return work();
  } catch (error: unknown) {
    return (error as { code: string }).code;
  }
};

describe('where the expected units of a return went (D5302)', () => {
  it.each([
    [3, 1, [2, 1, 0]],
    [2, 0, [2, 0, 1]],
    [0, 0, [0, 0, 3]],
    [3, 3, [0, 3, 0]],
    [1, 1, [0, 1, 2]],
  ])('splits three units, %i arrived and %i of them damaged', (total, damaged, result) => {
    expect(splitOf([units('7', 3)], [arrived('7', total, damaged)])).toEqual([line('7', result)]);
  });

  it('counts two lines of one variant as one of their sum, whatever line knows the product', () => {
    // Arrange: a cart line, another variant, and a gift line whose product was not kept
    const expected = [units('7', 1, null), units('8', 2), units('7', 3)];

    // Act
    const lines = splitOf(expected, [arrived('8', 2, 0), arrived('7', 3, 1, '3')]);

    // Assert
    expect(lines).toEqual([line('7', [2, 1, 1]), line('8', [2, 0, 0])]);
    expect(totalsOf(lines)).toEqual({ restock: 4, damaged: 1, missing: 1 });
  });

  it('tells one line per product for what comes back of packs, added to the same product sold alone (D6719)', () => {
    const ordered = [
      { id: '501', itemId: '201', componentId: '501', productId: '3', variantId: '7', quantity: 2 },
      { id: '502', itemId: '201', componentId: '502', productId: '4', variantId: '9', quantity: 1 },
      { id: '503', itemId: '202', componentId: '503', productId: '3', variantId: '7', quantity: 1 },
      { id: '203', itemId: '203', componentId: null, productId: '3', variantId: '7', quantity: 1 },
    ];
    const expected = allLeftOf(ordered, unitsLeftOf(ordered, []));

    const processed = splitOf(expected, [arrived('7', 3, 1), arrived('9', 1, 0)]);
    const inBulk = wholeOf(expected, 'restock');

    expect(processed).toEqual([line('7', [2, 1, 1]), line('9', [1, 0, 0], '4')]);
    expect(inBulk).toEqual([line('7', [4, 0, 0]), line('9', [1, 0, 0], '4')]);
  });

  it('accepts a product nobody knows, named as null or left out', () => {
    const expected = [units('7', 1, null)];
    for (const body of [arrived('7', 1, 0), arrived('7', 1, 0, null)]) {
      expect(splitOf(expected, [body])).toEqual([line('7', [1, 0, 0], null)]);
    }
  });

  it.each([
    ['more damaged than arrived', [arrived('7', 1, 2), arrived('8', 1, 0)]],
    ['more arrived than expected', [arrived('7', 4, 0), arrived('8', 1, 0)]],
    ['an expected variant left out', [arrived('7', 3, 0)]],
    ['a variant nobody expects', [arrived('7', 3, 0), arrived('8', 1, 0), arrived('9', 0, 0)]],
    ['a variant nobody expects in place of one', [arrived('7', 3, 0), arrived('9', 1, 0)]],
    ['another product than the line’s', [arrived('7', 3, 0, '4'), arrived('8', 1, 0)]],
    ['a product where none is known', [arrived('7', 3, 0), arrived('8', 1, 0, '3')]],
  ])('refuses %s', (_case, products) => {
    const expected = [units('7', 3), units('8', 1, null)];
    expect(codeOf(() => splitOf(expected, products))).toBe(C.QUANTITY_INVALID);
  });

  it.each([
    ['restock', [4, 0, 0]],
    ['damaged', [0, 4, 0]],
  ] as const)('sends every unit one way for a bulk outcome of %s (D5306)', (outcome, result) => {
    expect(wholeOf([units('7', 3), units('7', 1)], outcome)).toEqual([line('7', [...result])]);
  });
});
