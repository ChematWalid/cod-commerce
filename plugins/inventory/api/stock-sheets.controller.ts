import { RateLimit } from '@cod/plugin-rate-limit';
import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  confirmStockSheetBodySchema,
  CUSTOMERS_EXPORT_TRUNCATED_HEADER as EXPORT_TRUNCATED_HEADER,
  idSchema,
  INVENTORY_ROUTES as R,
  stockExportQuerySchema,
  type StockSheetPreview,
  type StockSheetResult,
  type StockSheetUpload,
  uploadInputSchema,
} from '@cod/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ExportStockService } from '../application/sheet/export-stock.service';
import { SheetNotFoundError } from '../domain/errors';
import { InventoryRestErrorFilter } from './error-mapping';
import { parsed } from './parsed-body';
import { INVENTORY_KEYS as K } from './permissions';
import { StockDesk } from './stock-desk';
import { StockSheetDesk } from './stock-sheet-desk';

interface HeaderResponse {
  setHeader(name: string, value: string): void;
}

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class StockSheetsController {
  constructor(
    private readonly desk: StockDesk,
    private readonly sheets: StockSheetDesk,
    private readonly exports: ExportStockService,
  ) {}

  @Get(R.export)
  @requirePermission(K.export)
  @RateLimit('inventory-export-ip')
  async export(
    @Ctx() ctx: RequestContext,
    @Query() query: unknown,
    @Res({ passthrough: true }) response: HeaderResponse,
  ): Promise<StreamableFile> {
    this.desk.assertHolds(ctx, K.view);
    const { format } = parsed(stockExportQuerySchema, query);
    const { seesPrices } = this.desk.sheetRightsOf(ctx);
    const { file, isCut } = await this.desk.run(ctx, (caller) => this.exports.export(caller, format, seesPrices));
    response.setHeader(EXPORT_TRUNCATED_HEADER, String(isCut));
    const disposition = `attachment; filename="stock.${file.extension}"`;
    return new StreamableFile(file.bytes, { type: file.contentType, disposition });
  }

  @Post(R.imports)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.import)
  @RateLimit('inventory-import-ip')
  async upload(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<StockSheetUpload> {
    this.desk.assertHolds(ctx, K.view);
    return this.sheets.invite(ctx, parsed(uploadInputSchema, body));
  }

  @Post(R.previewImport)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.import)
  @RateLimit('inventory-import-ip')
  async preview(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<StockSheetPreview> {
    this.desk.assertHolds(ctx, K.view);
    return this.sheets.preview(ctx, sheetIdOf(id));
  }

  @Post(R.confirmImport)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.import)
  @RateLimit('inventory-import-ip')
  async confirm(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<StockSheetResult> {
    this.desk.assertHolds(ctx, K.view);
    return this.sheets.confirm(ctx, sheetIdOf(id), parsed(confirmStockSheetBodySchema, body));
  }
}

function sheetIdOf(id: string): string {
  if (!idSchema.safeParse(id).success) throw new SheetNotFoundError();
  return id;
}
