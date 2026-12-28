import type { ImportFormat, StockSheetUpload, UploadCommand } from '@cod/shared';
import type { SheetLines } from '../sheet-rows';
import type { StockCaller } from './stock-desk.port';

export interface OpenedSheet extends SheetLines {
  readonly etag: string;
}

export interface SheetFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly extension: string;
}

export type SheetOwner = Pick<StockCaller, 'scope' | 'storeId'>;

export interface SheetFiles {
  invite(owner: SheetOwner, upload: UploadCommand): Promise<StockSheetUpload>;
  open(owner: SheetOwner, sheetId: string, etag?: string): Promise<OpenedSheet>;
  discard(owner: SheetOwner, sheetId: string): Promise<void>;
  write(
    format: ImportFormat,
    header: readonly string[],
    rows: readonly (readonly (string | number | null)[])[],
  ): Promise<SheetFile>;
}

export const SHEET_FILES: unique symbol = Symbol('SheetFiles');

export interface SheetActivity {
  readonly action: 'inventory.stock.exported' | 'inventory.stock.imported';
  readonly sheetId: string;
  readonly summary: string;
  readonly rowCount: number;
}

export interface SheetActivityLog {
  recordSheet(caller: StockCaller, activity: SheetActivity): Promise<void>;
}

export const SHEET_ACTIVITY_LOG: unique symbol = Symbol('SheetActivityLog');
