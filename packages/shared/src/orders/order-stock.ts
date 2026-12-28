export const ORDER_STOCK_FILTERS = ['short'] as const;

export const STOCK_CHECK_ID = 'stock';

/** What the stock check warns of before a confirm: units that are missing, or missing units of products that keep selling. */
export const STOCK_WARNINGS = { SHORT: 'stock.short', SHORT_BUT_SELLS_ON: 'stock.short-but-sells-on' } as const;

export interface OrderStockLine {
  readonly variantId: string;
  readonly isShort: boolean;
  readonly available?: number;
}

/** The counted products an open order still has to send; `available` only for a member who may see stock. */
export interface OrderStockView {
  readonly lines: readonly OrderStockLine[];
}
