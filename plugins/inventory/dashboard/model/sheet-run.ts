import {
  type ConfirmStockSheetBody,
  seenStockKeyOf,
  type StockSheetPreview,
  type StockSheetProblem,
  type StockSheetResult,
} from '@cod/shared';
import type { Words } from './words';

export interface SheetRun {
  readonly after: number;
  readonly leftCount: number;
  readonly leftOut: readonly StockSheetProblem[];
  readonly isDone: boolean;
}

export const runOf = ({ changes, problems }: StockSheetPreview): SheetRun => ({
  after: 0,
  leftCount: changes.length,
  leftOut: problems,
  isDone: false,
});

export function withAnswer(run: SheetRun, { nextAfter, leftCount, problems }: StockSheetResult): SheetRun {
  const known = new Set(run.leftOut.map(({ row }) => row));
  const added = problems.filter(({ row }) => !known.has(row));
  return {
    after: nextAfter ?? run.after,
    leftCount,
    leftOut: [...run.leftOut, ...added].sort((one, other) => one.row - other.row),
    isDone: nextAfter === null,
  };
}

export const confirmBodyOf = ({ etag, changes }: StockSheetPreview, { after }: SheetRun): ConfirmStockSheetBody => ({
  etag,
  seen: Object.fromEntries(changes.map((change) => [seenStockKeyOf(change), change.version])),
  after,
});

export function savedCountOf({ changes }: StockSheetPreview, { after, isDone, leftOut }: SheetRun): number {
  const notSaved = new Set(leftOut.map(({ row }) => row));
  return changes.filter(({ row }) => (isDone || row <= after) && !notSaved.has(row)).length;
}

export type SheetStep = 'review' | 'saving' | 'stopped' | 'done';

export function stepOf({ isDone }: SheetRun, isRunning: boolean, error: unknown): SheetStep {
  if (isRunning) return 'saving';
  if (error !== null) return 'stopped';
  return isDone ? 'done' : 'review';
}

export function endWordsOf(preview: StockSheetPreview, run: SheetRun): readonly Words[] {
  const saved: Words = {
    id: run.isDone ? 'inventory.sheet-saved' : 'inventory.sheet-saved-so-far',
    values: { count: savedCountOf(preview, run) },
  };
  const { length: count } = run.leftOut;
  return count === 0 ? [saved] : [saved, { id: 'inventory.sheet-left-out', values: { count } }];
}

export async function runSheet(
  start: SheetRun,
  send: (run: SheetRun) => Promise<StockSheetResult>,
  onProgress: (run: SheetRun) => void,
): Promise<SheetRun> {
  let run = start;
  while (!run.isDone) {
    run = withAnswer(run, await send(run));
    onProgress(run);
  }
  return run;
}
