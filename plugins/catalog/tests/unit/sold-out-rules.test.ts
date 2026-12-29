import { describe, expect, it } from 'vitest';
import { isVariantOrderable, isVariantSoldOut, matters, stockProblemOf } from '../../domain/sold-out';
import { aSaleState } from '../support/sale-states';

describe('isVariantSoldOut', () => {
  const variantOf = (countedFromStock: boolean, soldOut: boolean, empty: readonly string[]) =>
    isVariantSoldOut(
      aSaleState({
        countedFromStock,
        soldOut,
        isSwitchedOff: soldOut && !countedFromStock,
        unitsLeft: new Map(empty.map((id) => [id, 0])),
      }),
      '7',
    );

  it.each([
    ['empty, whatever the product says', variantOf(false, false, ['7']), true],
    ['switched off with its product', variantOf(false, true, []), true],
    ['left over in a product whose visible variants are all empty', variantOf(true, true, ['8']), false],
    ['available', variantOf(true, false, ['8']), false],
  ])('answers for a variant that is %s', (_case, answer, expected) => {
    expect(answer).toBe(expected);
  });
});

describe('a pack (D6714)', () => {
  const PACK = '90';
  const packOf = (state: Parameters<typeof aSaleState>[0]) => aSaleState({ isPack: true, ...state });
  const short = new Set([PACK]);

  it.each([
    ['full', packOf({}), false, true],
    ['short of a product that keeps selling', packOf({ shortPacks: short }), true, true],
    ['short of a product that takes no orders', packOf({ shortPacks: short, stoppedPacks: short }), true, false],
    ['switched off by hand', packOf({ isSwitchedOff: true, soldOut: true }), true, false],
    ['whole while another size is short', packOf({ shortPacks: new Set(['91']) }), false, true],
  ])('that is %s says whether it is sold out and can be ordered', (_case, pack, soldOut, orderable) => {
    expect(isVariantSoldOut(pack, PACK)).toBe(soldOut);
    expect([true, false, null].map((stored) => isVariantOrderable(pack, PACK, stored))).toEqual([
      orderable,
      orderable,
      orderable,
    ]);
    expect(stockProblemOf(pack, PACK, 3)).toBe(orderable ? null : 'sold-out');
  });

  it('leaves the answer of any other product to its own setting', () => {
    const empty = aSaleState({ countedFromStock: true, soldOut: true, unitsLeft: new Map([['7', 0]]) });

    expect([true, false].map((stored) => isVariantOrderable(empty, '7', stored))).toEqual([true, false]);
    expect(isVariantOrderable(aSaleState({}), '7', false)).toBe(true);
  });
});

describe('a stock change matters to the shop (D6715)', () => {
  it.each([
    ['a pack that needs 4 falls short', [4, 3], 4, true],
    ['it can be filled again', [3, 4], 4, true],
    ['enough is left for it', [5, 4], 4, false],
    ['it was short already', [3, 2], 4, true],
    ['the last unit goes and no pack holds it', [1, 0], undefined, true],
    ['some are left and no pack holds it', [2, 1], undefined, false],
    ['orders past the shelf get fewer', [-2, -1], 4, false],
    ['goods arrive for orders past the shelf', [-1, 3], undefined, true],
    ['nothing moved', [1, 1], 4, false],
  ] as const)('%s: %j', (_case, [before, after], unitsNeeded, expected) => {
    expect(matters({ before, after }, unitsNeeded)).toBe(expected);
  });
});

describe('stockProblemOf', () => {
  const counted = (left: number) => aSaleState({ countedFromStock: true, unitsLeft: new Map([['7', left]]) });
  const uncounted = (soldOut: boolean) => aSaleState({ soldOut, isSwitchedOff: soldOut });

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
