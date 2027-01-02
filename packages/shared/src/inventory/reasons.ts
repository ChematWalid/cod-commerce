/** Reasons a member picks by hand; `received` means bought. */
export const MANUAL_STOCK_REASONS = [
  'received',
  'correction',
  'stock_count',
  'damaged',
  'theft_or_loss',
  'promotion_or_gift',
] as const;

/** Reasons that state how many units there are, so they hold also when nothing changes. */
export const COUNT_STOCK_REASONS = [
  'correction',
  'stock_count',
] as const satisfies readonly (typeof MANUAL_STOCK_REASONS)[number][];

export const EVENT_STOCK_REASONS = [
  'order_dispatched',
  'dispatch_cancelled',
  'return_restocked',
  'return_damaged',
  'return_missing',
  'return_reversed',
  'price_change',
  'parcel_lost',
  'parcel_lost_reversed',
  'missing_found',
  'missing_damaged',
  'missing_written_off',
  'transfer',
  'entry_corrected',
  'found_after_count',
  'never_sent_after_count',
] as const;

export const STOCK_REASONS = [...MANUAL_STOCK_REASONS, ...EVENT_STOCK_REASONS] as const;

export type StockReason = (typeof STOCK_REASONS)[number];

export const isCountReason = (reason: StockReason): boolean =>
  (COUNT_STOCK_REASONS as readonly StockReason[]).includes(reason);
