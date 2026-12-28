import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import {
  ACTIVITY_ACTIONS,
  type ConfirmStockSheetBody,
  type StockSheetPreview,
  type StockSheetProblem,
  type StockSheetResult,
  type StockSheetUpload,
  type UploadCommand,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ApplySheetService, batchesOf } from '../application/sheet/apply-sheet.service';
import { ReviewSheetService, type SheetReview } from '../application/sheet/review-sheet.service';
import type { SheetOutcome } from '../application/sheet/sheet-outcome';
import {
  SHEET_ACTIVITY_LOG,
  SHEET_FILES,
  type SheetActivityLog,
  type SheetFiles,
  type SheetOwner,
} from '../domain/ports/stock-sheet.port';
import { sheetRowsOf } from '../domain/sheet-rows';
import { StockDesk } from './stock-desk';

interface ReviewedSheet extends SheetReview {
  readonly etag: string;
}

const ownerOf = (ctx: RequestContext): SheetOwner => {
  const { businessId, activeStoreId: storeId } = tenantOf(ctx);
  return { scope: new RequestTenantScope(ctx, businessId), storeId };
};

const problemsIn = (outcomes: readonly SheetOutcome[]): StockSheetProblem[] =>
  outcomes.flatMap((outcome) => (outcome.kind === 'refused' ? [outcome.problem] : []));
const countOf = (outcomes: readonly SheetOutcome[], kind: SheetOutcome['kind']): number =>
  outcomes.filter((outcome) => outcome.kind === kind).length;

@Injectable()
export class StockSheetDesk {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly desk: StockDesk,
    private readonly reviews: ReviewSheetService,
    private readonly sheets: ApplySheetService,
    @Inject(SHEET_FILES) private readonly files: SheetFiles,
    @Inject(SHEET_ACTIVITY_LOG) private readonly activity: SheetActivityLog,
  ) {}

  invite(ctx: RequestContext, upload: UploadCommand): Promise<StockSheetUpload> {
    return this.files.invite(ownerOf(ctx), upload);
  }

  async preview(ctx: RequestContext, importId: string): Promise<StockSheetPreview> {
    const { etag, unchangedCount, changes, problems } = await this.review(ctx, importId);
    return { importId, etag, unchangedCount, changes: changes.map(({ view }) => view), problems };
  }

  async confirm(
    ctx: RequestContext,
    importId: string,
    { etag, seen: versions }: ConfirmStockSheetBody,
  ): Promise<StockSheetResult> {
    const { changes, problems, unchangedCount } = await this.review(ctx, importId, etag);
    const rights = this.desk.sheetRightsOf(ctx);
    const outcomes: SheetOutcome[] = [];
    for (const rows of batchesOf(changes)) {
      outcomes.push(...(await this.desk.run(ctx, (caller) => this.sheets.apply(caller, rows, { rights, versions }))));
    }
    const appliedCount = countOf(outcomes, 'applied');
    await this.close(ctx, importId, appliedCount);
    return {
      appliedCount,
      unchangedCount: unchangedCount + countOf(outcomes, 'unchanged'),
      problems: [...problems, ...problemsIn(outcomes)].sort((one, other) => one.row - other.row),
    };
  }

  private async review(ctx: RequestContext, importId: string, etag?: string): Promise<ReviewedSheet> {
    const rights = this.desk.sheetRightsOf(ctx);
    const sheet = await this.files.open(ownerOf(ctx), importId, etag);
    const rows = sheetRowsOf(sheet, rights.seesPrices);
    return { etag: sheet.etag, ...(await this.desk.run(ctx, (caller) => this.reviews.review(caller, rows, rights))) };
  }

  private async close(ctx: RequestContext, sheetId: string, rowCount: number): Promise<void> {
    await this.desk.run(ctx, (caller) =>
      this.activity.recordSheet(caller, {
        action: ACTIVITY_ACTIONS.STOCK_IMPORTED,
        sheetId,
        summary: `Stock sheet applied: ${String(rowCount)} rows`,
        rowCount,
      }),
    );
    await this.files.discard(ownerOf(ctx), sheetId);
  }
}
