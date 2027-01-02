import { STOCK_SHEET_PART_MAX, type StockSheetProblem, type StockSheetResult } from '@cod/shared';
import type { ReviewedChange, SheetReview } from './review-sheet.service';
import type { SheetOutcome } from './sheet-outcome';

export interface SheetPart {
  readonly changes: readonly ReviewedChange[];
  readonly problems: readonly StockSheetProblem[];
  readonly unchangedCount: number;
  readonly leftCount: number;
  readonly nextAfter: number | null;
}

export function partOf({ changes, problems, unchangedRows, firstRows }: SheetReview, after: number): SheetPart {
  const firstRowOf = (row: number): number => firstRows.get(row) ?? row;
  const ahead = changes
    .filter(({ row }) => firstRowOf(row.row) > after)
    .sort((one, other) => firstRowOf(one.row.row) - firstRowOf(other.row.row) || one.row.row - other.row.row);
  const part = ahead.slice(0, partLengthOf(ahead));
  const leftCount = ahead.length - part.length;
  const nextAfter = leftCount === 0 ? null : firstRowOf(part.at(-1)?.row.row ?? after);
  const isInPart = (row: number): boolean =>
    firstRowOf(row) > after && (nextAfter === null || firstRowOf(row) <= nextAfter);
  return {
    changes: part,
    problems: problems.filter(({ row }) => isInPart(row)),
    unchangedCount: unchangedRows.filter(isInPart).length,
    leftCount,
    nextAfter,
  };
}

function partLengthOf(ahead: readonly ReviewedChange[]): number {
  let length = Math.min(STOCK_SHEET_PART_MAX, ahead.length);
  while (length < ahead.length && ahead[length]?.variant.variantId === ahead[length - 1]?.variant.variantId) {
    length += 1;
  }
  return length;
}

export const appliedIn = (outcomes: readonly SheetOutcome[]): number =>
  outcomes.filter(({ kind }) => kind === 'applied').length;

export function resultOf(part: SheetPart, outcomes: readonly SheetOutcome[]): StockSheetResult {
  const leftOut = outcomes.flatMap((outcome) => (outcome.kind === 'refused' ? [outcome.problem] : []));
  return {
    appliedCount: appliedIn(outcomes),
    unchangedCount: part.unchangedCount + outcomes.filter(({ kind }) => kind === 'unchanged').length,
    leftCount: part.leftCount,
    nextAfter: part.nextAfter,
    problems: [...part.problems, ...leftOut].sort((one, other) => one.row - other.row),
  };
}
