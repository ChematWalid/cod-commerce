import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import {
  ACTIVITY_ACTIONS,
  type ConfirmStockSheetBody,
  type StockSheetPreview,
  type StockSheetResult,
  type StockSheetUpload,
  type UploadCommand,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ApplySheetService, type SeenStock } from '../application/sheet/apply-sheet.service';
import { ReviewSheetService } from '../application/sheet/review-sheet.service';
import type { NamedRow, SheetOutcome } from '../application/sheet/sheet-outcome';
import { appliedIn, partOf, resultOf } from '../application/sheet/sheet-part';
import { SheetTelemetry } from '../domain/ports/sheet-telemetry.port';
import type { StockCaller } from '../domain/ports/stock-desk.port';
import {
  type OpenedSheet,
  SHEET_ACTIVITY_LOG,
  SHEET_FILES,
  type SheetActivityLog,
  type SheetFiles,
  type SheetOwner,
} from '../domain/ports/stock-sheet.port';
import { type SheetRow, sheetRowsOf } from '../domain/sheet-rows';
import type { SheetRights } from '../domain/sheet-verdict';
import { StockDesk } from './stock-desk';

interface OpenSheet {
  readonly sheet: OpenedSheet;
  readonly rows: readonly SheetRow[];
  readonly rights: SheetRights;
}

const ownerOf = (ctx: RequestContext): SheetOwner => {
  const { businessId, activeStoreId: storeId } = tenantOf(ctx);
  return { scope: new RequestTenantScope(ctx, businessId), storeId };
};

@Injectable()
export class StockSheetDesk {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly desk: StockDesk,
    private readonly reviews: ReviewSheetService,
    private readonly sheets: ApplySheetService,
    private readonly telemetry: SheetTelemetry,
    @Inject(SHEET_FILES) private readonly files: SheetFiles,
    @Inject(SHEET_ACTIVITY_LOG) private readonly activity: SheetActivityLog,
  ) {}

  invite(ctx: RequestContext, upload: UploadCommand): Promise<StockSheetUpload> {
    return this.files.invite(ownerOf(ctx), upload);
  }

  preview(ctx: RequestContext, importId: string): Promise<StockSheetPreview> {
    return this.telemetry.previewing(() => this.reviewed(ctx, importId));
  }

  confirm(ctx: RequestContext, importId: string, body: ConfirmStockSheetBody): Promise<StockSheetResult> {
    const { businessId, activeStoreId: storeId } = tenantOf(ctx);
    const sheet = { businessId, storeId, sheetId: importId };
    return this.telemetry.confirming(sheet, () => this.confirmed(ctx, importId, body));
  }

  private async reviewed(ctx: RequestContext, importId: string): Promise<StockSheetPreview> {
    const { sheet, rows, rights } = await this.open(ctx, importId);
    const review = await this.desk.run(ctx, (caller) => this.reviews.review(caller, rows, rights));
    const { changes, problems, unchangedRows, keptLowQuantityCount } = review;
    return {
      importId,
      etag: sheet.etag,
      unchangedCount: unchangedRows.length,
      keptLowQuantityCount,
      changes: changes.map(({ view }) => view),
      problems,
    };
  }

  private async confirmed(
    ctx: RequestContext,
    importId: string,
    { etag, seen: versions, after }: ConfirmStockSheetBody,
  ): Promise<StockSheetResult> {
    const { rows, rights } = await this.open(ctx, importId, etag);
    const review = await this.desk.run(ctx, (caller) => this.reviews.compare(caller, rows, rights));
    const part = partOf(review, after);
    const seen = { rights, versions };
    const outcomes =
      part.changes.length === 0
        ? []
        : await this.desk.run(ctx, (caller) => this.apply(caller, importId, part.changes, seen));
    if (part.nextAfter === null) await this.files.discard(ownerOf(ctx), importId);
    return resultOf(part, outcomes);
  }

  private async apply(
    caller: StockCaller,
    sheetId: string,
    changes: readonly NamedRow[],
    seen: SeenStock,
  ): Promise<readonly SheetOutcome[]> {
    const outcomes = await this.sheets.apply(caller, changes, seen);
    const rowCount = appliedIn(outcomes);
    if (rowCount === 0) return outcomes;
    await this.activity.recordSheet(caller, {
      action: ACTIVITY_ACTIONS.STOCK_IMPORTED,
      sheetId,
      summary: `Stock sheet applied: ${String(rowCount)} rows`,
      rowCount,
    });
    return outcomes;
  }

  private async open(ctx: RequestContext, importId: string, etag?: string): Promise<OpenSheet> {
    const rights = this.desk.sheetRightsOf(ctx);
    const sheet = await this.files.open(ownerOf(ctx), importId, etag);
    return { sheet, rows: sheetRowsOf(sheet, rights.seesPrices), rights };
  }
}
