import { describe, expect, it } from 'vitest';
import { isOrderable, isVariantSoldOut, stockProblemOf } from '../../domain/sold-out';

describe('isOrderable (D2108)', () => {
  it.each([
    [{ soldOut: false, allowOutOfStockOrders: false }, true],
    [{ soldOut: true, allowOutOfStockOrders: true }, true],
    [{ soldOut: true, allowOutOfStockOrders: false }, false],
  ])('%o is orderable: %s', (state, orderable) => {
    // Act / Assert
    expect(isOrderable(state)).toBe(orderable);
  });
});

describe('isVariantSoldOut', () => {
  const variantOf = (countedFromStock: boolean, soldOut: boolean, empty: readonly string[]) =>
    isVariantSoldOut({ countedFromStock, soldOut, unitsLeft: new Map(empty.map((id) => [id, 0])) }, '7');

  it.each([
    ['empty, whatever the product says', variantOf(false, false, ['7']), true],
    ['switched off with its product', variantOf(false, true, []), true],
    ['left over in a product whose visible variants are all empty', variantOf(true, true, ['8']), false],
    ['available', variantOf(true, false, ['8']), false],
  ])('answers for a variant that is %s', (_case, answer, expected) => {
    expect(answer).toBe(expected);
  });
});

describe('stockProblemOf', () => {
  const counted = (left: number) => ({ countedFromStock: true, soldOut: false, unitsLeft: new Map([['7', left]]) });
  const uncounted = (soldOut: boolean) => ({ countedFromStock: false, soldOut, unitsLeft: new Map<string, number>() });

  it.each([
    ['none left', counted(0), 'sold-out'],
    ['more reserved than on the shelf', counted(-2), 'sold-out'],
    ['fewer left than asked', counted(2), 'too-few-left'],
    ['exactly enough left', counted(3), null],
    ['uncounted and available', uncounted(false), null],
    ['uncounted and switched off', uncounted(true), 'sold-out'],
  ])('answers three units of a variant with %s', (_case, product, expected) => {
    expect(stockProblemOf(product, '7', 3)).toBe(expected);
  });
});
