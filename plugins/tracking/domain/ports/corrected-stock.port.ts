import type { CountedSince, TenantScope } from '@cod/shared';

export interface OrderOfStock {
  readonly codOrderId: string;
  readonly storeId: string;
}

export interface CorrectedStock {
  /** What undoing each return of the order, or the loss of its parcel (`returnId` null), would leave as counted now. */
  countedSince(
    scope: TenantScope,
    order: OrderOfStock,
  ): Promise<readonly (CountedSince & { readonly returnId: string | null })[]>;
  /** What corrections of the order's parcel ends did leave as counted. */
  leftAsCounted(
    scope: TenantScope,
    order: OrderOfStock,
  ): Promise<readonly (CountedSince & { readonly endId: string })[]>;
}

/** Where inventory says what a corrected end leaves as counted. */
export interface CorrectedStockRegistrar {
  register(stock: CorrectedStock): void;
}
export const CORRECTED_STOCK_REGISTRAR: unique symbol = Symbol('CorrectedStockRegistrar');
