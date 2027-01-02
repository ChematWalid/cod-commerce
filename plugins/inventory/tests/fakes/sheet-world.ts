import { seenStockKeyOf, type StockSheetProblem, type StockSheetResult } from '@cod/shared';
import { ApplySheetService } from '../../application/sheet/apply-sheet.service';
import { ReviewSheetService, type SheetReview } from '../../application/sheet/review-sheet.service';
import { partOf, resultOf } from '../../application/sheet/sheet-part';
import { sheetRowsOf } from '../../domain/sheet-rows';
import type { SheetRights } from '../../domain/sheet-verdict';
import { CALLER, StockWorld } from './stock-world';

export const WITHOUT_LOCATIONS_RIGHT: SheetRights = { seesPrices: true, editsPrices: true, editsLowLevels: true };
export const EVERY_RIGHT: SheetRights = { ...WITHOUT_LOCATIONS_RIGHT, namesLocations: true };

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

  async confirmPart(
    rows: readonly string[],
    versions: Readonly<Record<string, string>>,
    { after = 0, rights = EVERY_RIGHT } = {},
  ) {
    const compared = await this.reviews.compare(CALLER, sheetRowsOf(linesOf(...rows), true), rights);
    const part = partOf(compared, after);
    return resultOf(part, await this.sheets.apply(CALLER, part.changes, { rights, versions }));
  }

  async confirm(rows: readonly string[], { changes }: SheetReview, rights = EVERY_RIGHT) {
    const versions = Object.fromEntries(changes.map(({ view }) => [seenStockKeyOf(view), view.version]));
    const problems: StockSheetProblem[] = [];
    let appliedCount = 0;
    let after: number | null = 0;
    while (after !== null) {
      const result: StockSheetResult = await this.confirmPart(rows, versions, { after, rights });
      appliedCount += result.appliedCount;
      problems.push(...result.problems);
      after = result.nextAfter;
    }
    return { appliedCount, problems: problems.map(({ row, problem }) => [row, problem]) };
  }
}
