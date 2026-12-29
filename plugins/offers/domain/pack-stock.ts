import { isAsked, type LineProblem, type LineProblemReason, type PackedUnits, unitsPerVariant } from '@cod/shared';
import type { SentLine } from './pack-contents';
import type { PackPosition, PacksByVariant } from './ports/pack-options.port';

const WHAT_NO_OTHER_CHOICE_MENDS_FIRST: readonly LineProblemReason[] = ['sold-out', 'too-few-left', 'pack-changed'];

type Shortages = ReadonlyMap<string, LineProblemReason>;

const unitsWithoutChoice = (positions: readonly PackPosition[]): ReadonlyMap<string, number> =>
  unitsPerVariant(
    positions
      .filter((position) => !isAsked(position))
      .flatMap(({ quantity, choices }) => choices.map(({ variantId }) => ({ variantId, quantity }))),
  );

function packStockProblemOf(
  positions: readonly PackPosition[],
  contents: readonly PackedUnits[],
  shortages: Shortages,
): LineProblemReason | undefined {
  const fixed = unitsWithoutChoice(positions);
  const reasons = contents.flatMap(({ variantId, quantity }): LineProblemReason[] => {
    const shortage = shortages.get(variantId);
    if (shortage === undefined) return [];
    const fixedUnits = fixed.get(variantId) ?? 0;
    const isAlwaysShort = shortage === 'sold-out' && fixedUnits > 0;
    return [quantity > fixedUnits && !isAlwaysShort ? 'pack-changed' : shortage];
  });
  return WHAT_NO_OTHER_CHOICE_MENDS_FIRST.find((reason) => reasons.includes(reason));
}

/** The packs that hold a product which can't be ordered now, each named by its own variant and line only (D6727). */
export function packStockProblemsOf(
  lines: readonly SentLine[],
  packs: PacksByVariant,
  stockProblems: readonly LineProblem[],
): LineProblem[] {
  const shortages: Shortages = new Map(stockProblems.map(({ variantId, reason }) => [variantId, reason]));
  return lines.flatMap(({ variantId, contents, line }) => {
    const reason = packStockProblemOf(packs.get(variantId) ?? [], contents ?? [], shortages);
    return reason === undefined ? [] : [{ variantId, reason, line }];
  });
}
