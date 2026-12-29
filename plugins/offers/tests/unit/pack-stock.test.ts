import { type LineProblem, type LineProblemReason, unitsPerVariant } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { packStockProblemsOf } from '../../domain/pack-stock';
import type { PackPosition } from '../../domain/ports/pack-options.port';

const PACK = '90';
const [RED, BLUE, CAP] = ['31', '32', '41'];
const choicesOf = (...variantIds: string[]) => variantIds.map((variantId) => ({ variantId }));
const SHIRT: PackPosition = { productId: '3', quantity: 1, isOpen: true, choices: choicesOf(RED, BLUE) };
const ONLY_RED: PackPosition = { productId: '3', quantity: 1, isOpen: false, choices: choicesOf(RED) };
const PINNED_CAP: PackPosition = { productId: '4', quantity: 1, isOpen: false, choices: choicesOf(CAP) };
const LAST_CAP: PackPosition = { ...PINNED_CAP, isOpen: true };

const units = (variantId: string, quantity = 1) => ({ variantId, quantity });
const short = (variantId: string, reason: LineProblemReason): LineProblem => ({ variantId, reason });
const contentsWithFirstChoices = (positions: readonly PackPosition[]) => {
  const picked = positions.flatMap(({ quantity, choices }) =>
    choices.slice(0, 1).map((choice) => ({ ...choice, quantity })),
  );
  return [...unitsPerVariant(picked)].map(([variantId, quantity]) => units(variantId, quantity));
};

describe('packStockProblemsOf', () => {
  it.each([
    ['a chosen product that is sold out', [SHIRT], [short(RED, 'sold-out')], 'pack-changed'],
    ['a chosen product with too few left', [SHIRT], [short(RED, 'too-few-left')], 'too-few-left'],
    ['a pinned product that is sold out', [PINNED_CAP], [short(CAP, 'sold-out')], 'sold-out'],
    ['a pinned product with too few left', [PINNED_CAP], [short(CAP, 'too-few-left')], 'too-few-left'],
    ['the only choice of an open position', [LAST_CAP], [short(CAP, 'sold-out')], 'sold-out'],
    ['one both pinned and chosen, sold out', [SHIRT, ONLY_RED], [short(RED, 'sold-out')], 'sold-out'],
    ['one both pinned and chosen, too few left', [SHIRT, ONLY_RED], [short(RED, 'too-few-left')], 'too-few-left'],
    [
      'a chosen and a pinned product at once',
      [SHIRT, PINNED_CAP],
      [short(RED, 'sold-out'), short(CAP, 'sold-out')],
      'sold-out',
    ],
  ])('answers for %s once, on the line of the pack', (_what, positions, problems, reason) => {
    const contents = contentsWithFirstChoices(positions);

    const answer = packStockProblemsOf([{ ...units(PACK), contents, line: 2 }], new Map([[PACK, positions]]), problems);

    expect(answer).toEqual([{ variantId: PACK, reason, line: 2 }]);
  });

  it('names only the lines whose pack holds the product', () => {
    const lines = [RED, BLUE, RED].map((picked, line) => ({
      ...units(PACK),
      contents: [units(picked)],
      line,
    }));

    const problems = packStockProblemsOf(lines, new Map([[PACK, [SHIRT]]]), [short(RED, 'sold-out')]);

    expect(problems.map(({ line }) => line)).toEqual([0, 2]);
  });
});
