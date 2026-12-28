import type { StockSheetProblem } from '@cod/shared';
import { ApplySheetService, batchesOf } from '../../application/sheet/apply-sheet.service';
import { ReviewSheetService, type SheetReview } from '../../application/sheet/review-sheet.service';
import { sheetRowsOf } from '../../domain/sheet-rows';
import type { SheetRights } from '../../domain/sheet-verdict';
import { CALLER, StockWorld } from './stock-world';

export const EVERY_RIGHT: SheetRights = { seesPrices: true, editsPrices: true, editsLowLevels: true };

export const linesOf = (...rows: readonly string[]) => ({
  lines: rows.map((row, index) => ({ number: index + 1, cells: row.split(',') })),
  isCut: false,
});

export class SheetWorld extends StockWorld {
  private readonly reviews = new ReviewSheetService(this.ports);
  private readonly sheets = new ApplySheetService(this.ports, this.counting, this.writer);

  review(rows: readonly string[], rights = EVERY_RIGHT): Promise<SheetReview> {
    return this.reviews.review(CALLER, sheetRowsOf(linesOf(...rows), rights.seesPrices), rights);
  }

  async confirm(rows: readonly string[], seen: SheetReview, rights = EVERY_RIGHT) {
    const versions = Object.fromEntries(seen.changes.map(({ view }) => [view.variantId, view.version]));
    const review = await this.review(rows, rights);
    const problems: StockSheetProblem[] = [...review.problems];
    let appliedCount = 0;
    for (const batch of batchesOf(review.changes)) {
      for (const outcome of await this.sheets.apply(CALLER, batch, { rights, versions })) {
        if (outcome.kind === 'applied') appliedCount += 1;
        if (outcome.kind === 'refused') problems.push(outcome.problem);
      }
    }
    return { appliedCount, problems: problems.map(({ row, problem }) => [row, problem]) };
  }
}
