/** Reasons a member picks by hand; `received` means bought. */
export const MANUAL_STOCK_REASONS = [
  'received',
  'correction',
  'stock_count',
  'damaged',
  'theft_or_loss',
  'promotion_or_gift',
] as const;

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
] as const;

export const STOCK_REASONS = [...MANUAL_STOCK_REASONS, ...EVENT_STOCK_REASONS] as const;

export type StockReason = (typeof STOCK_REASONS)[number];
