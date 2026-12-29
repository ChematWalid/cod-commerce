import { isAsked, type LineProblem, type LineProblemReason, type PackedUnits } from '@cod/shared';
import type { SentLine } from './pack-contents';
import type { PackPosition, PacksByVariant } from './ports/pack-options.port';

const WHAT_NO_OTHER_CHOICE_MENDS_FIRST: readonly LineProblemReason[] = ['sold-out', 'too-few-left', 'pack-changed'];

type Shortages = ReadonlyMap<string, LineProblemReason>;

const packedWithoutChoice = (positions: readonly PackPosition[]): ReadonlySet<string> =>
  new Set(
    positions
      .filter((position) => !isAsked(position))
      .flatMap(({ choices }) => choices.map(({ variantId }) => variantId)),
  );

function packStockProblemOf(
  positions: readonly PackPosition[],
  contents: readonly PackedUnits[],
  shortages: Shortages,
): LineProblemReason | undefined {
  const fixed = packedWithoutChoice(positions);
  const reasons = contents.flatMap(({ variantId }): LineProblemReason[] => {
    const shortage = shortages.get(variantId);
    if (shortage === undefined) return [];
    return [shortage === 'sold-out' && !fixed.has(variantId) ? 'pack-changed' : shortage];
  });
  return WHAT_NO_OTHER_CHOICE_MENDS_FIRST.find((reason) => reasons.includes(reason));
}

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
