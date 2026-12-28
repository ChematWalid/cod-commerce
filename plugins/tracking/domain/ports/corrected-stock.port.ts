import type { CountedSince, TenantScope, UndoneStock } from '@cod/shared';

export interface OrderOfStock {
  readonly codOrderId: string;
  readonly storeId: string;
}

export interface CorrectedStock {
  /** What undoing the loss of the order's parcel would leave as counted now. */
  countedSince(scope: TenantScope, order: OrderOfStock): Promise<readonly CountedSince[]>;
  /** What undoing these returns, in this order, would do to the stock now. */
  undoing(
    scope: TenantScope,
    storeId: string,
    returnIds: readonly string[],
  ): Promise<readonly (UndoneStock & { readonly returnId: string })[]>;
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
