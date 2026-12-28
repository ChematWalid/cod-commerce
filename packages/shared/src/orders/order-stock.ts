export const ORDER_STOCK_FILTERS = ['short'] as const;

export const STOCK_CHECK_ID = 'stock';

/** What the stock check says of a confirm: units are missing, all of them of products that keep selling, or it failed. */
export const STOCK_WARNINGS = {
  SHORT: 'stock.short',
  SHORT_BUT_SELLS_ON: 'stock.short-but-sells-on',
  NOT_CHECKED: 'stock.not-checked',
} as const;

export interface OrderStockLine {
  readonly variantId: string;
  readonly isShort: boolean;
  readonly available?: number;
}

/** The counted products an open order still has to send; `available` only for a member who may see stock. */
export interface OrderStockView {
  readonly lines: readonly OrderStockLine[];
}
