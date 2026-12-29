import type { StockSheetResult } from '@cod/shared';

export interface ConfirmedSheet {
  readonly businessId: string;
  readonly storeId: string;
  readonly sheetId: string;
}

export abstract class SheetTelemetry {
  abstract previewing<T>(work: () => Promise<T>): Promise<T>;
  abstract confirming(sheet: ConfirmedSheet, work: () => Promise<StockSheetResult>): Promise<StockSheetResult>;
}
