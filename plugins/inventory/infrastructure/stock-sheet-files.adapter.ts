import {
  CATALOG_IMPORT_OBJECT_STORAGE,
  type CatalogImportObjectStorage,
  type ObjectKey,
  sniffSpreadsheet,
  spreadsheetFormats,
  stockSheetKey,
} from '@cod/plugin-catalog-import';
import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import {
  CATALOG_IMPORT_ERROR_CODES as C,
  DomainError,
  IMPORT_CONTENT_TYPE_OF_FORMAT,
  IMPORT_FORMATS,
  IMPORT_HEADER_WINDOW_ROWS,
  IMPORT_MAX_BYTES,
  IMPORT_PARSE_DEADLINE_MS,
  type ImportFormat,
  STOCK_SHEET_MAX_ROWS,
  type StockSheetUpload,
  toStoreId,
  UPLOAD_URL_TTL_SECONDS,
  type UploadCommand,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { SheetChangedError, SheetNotFoundError, SheetTooLargeError, SheetUnreadableError } from '../domain/errors';
import type { OpenedSheet, SheetFile, SheetFiles, SheetOwner } from '../domain/ports/stock-sheet.port';
import type { SheetLines } from '../domain/sheet-rows';

const LOG_CONTEXT = 'Inventory';
const READ_ROWS = IMPORT_HEADER_WINDOW_ROWS + STOCK_SHEET_MAX_ROWS;

const REFUSALS: ReadonlyMap<string, new () => DomainError> = new Map<string, new () => DomainError>([
  [C.FILE_TYPE, SheetUnreadableError],
  [C.FILE_TOO_LARGE, SheetTooLargeError],
  [C.JOB_STATE, SheetChangedError],
]);

const keyOf = ({ scope, storeId }: SheetOwner, sheetId: string): ObjectKey =>
  stockSheetKey({ businessId: scope.businessId, storeId: toStoreId(storeId) }, sheetId);

@Injectable()
export class StockSheetFiles implements SheetFiles {
  private readonly formats = spreadsheetFormats();

  constructor(
    @Inject(CATALOG_IMPORT_OBJECT_STORAGE) private readonly storage: CatalogImportObjectStorage,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {}

  async invite(owner: SheetOwner, { size, contentType }: UploadCommand): Promise<StockSheetUpload> {
    const importId = this.ids.next();
    const rule = { contentType, size, ttlSeconds: UPLOAD_URL_TTL_SECONDS };
    const { url, method, headers, expiresAt } = await this.storage.presignPut(keyOf(owner, importId), rule);
    return { importId, uploadUrl: url, method, headers, expiresAt: expiresAt.toISOString() };
  }

  async open(owner: SheetOwner, sheetId: string, etag?: string): Promise<OpenedSheet> {
    const key = keyOf(owner, sheetId);
    const head = await this.storage.head(key);
    if (head === null) throw new SheetNotFoundError();
    if (etag !== undefined && etag !== head.etag) throw new SheetChangedError();
    const format = IMPORT_FORMATS.find((known) => IMPORT_CONTENT_TYPE_OF_FORMAT[known] === head.contentType);
    if (format === undefined) throw new SheetUnreadableError();
    try {
      const bytes = await this.storage.read(key, { maxBytes: IMPORT_MAX_BYTES, ifMatch: head.etag });
      return { etag: head.etag, ...(await this.linesOf(format, bytes)) };
    } catch (error: unknown) {
      const Refusal = error instanceof DomainError ? REFUSALS.get(error.code) : undefined;
      throw Refusal === undefined ? error : new Refusal();
    }
  }

  async discard(owner: SheetOwner, sheetId: string): Promise<void> {
    try {
      await this.storage.delete(keyOf(owner, sheetId));
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'inventory.sheet_not_deleted', sheetId, reason }), LOG_CONTEXT);
    }
  }

  async write(
    format: ImportFormat,
    header: readonly string[],
    rows: readonly (readonly (string | number | null)[])[],
  ): Promise<SheetFile> {
    const { writer, contentType, extension } = this.formats.get(format);
    return { bytes: await writer.write(header, rows), contentType, extension };
  }

  private async linesOf(format: ImportFormat, bytes: Uint8Array): Promise<SheetLines> {
    if (sniffSpreadsheet(bytes) !== format) throw new SheetUnreadableError();
    const deadlineAt = Date.now() + IMPORT_PARSE_DEADLINE_MS;
    const limits = { maxRows: READ_ROWS, deadlineAt, now: () => Date.now(), unreadFormulaText: '=' };
    const { rows: lines, truncated: isCut } = await this.formats.get(format).reader.read(bytes, limits);
    return { lines, isCut };
  }
}
