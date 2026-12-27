/** Why a member moves stock by hand. `received` means bought (D6122). */
export const MANUAL_STOCK_REASONS = [
  'received',
  'correction',
  'stock_count',
  'damaged',
  'theft_or_loss',
  'promotion_or_gift',
] as const;

/** Why the platform moves stock: an order, parcel, return or price event, or a settled missing unit. */
export const EVENT_STOCK_REASONS = [
  'order_dispatched',
  'dispatch_cancelled',
  'return_restocked',
  'return_damaged',
  'return_missing',
  'price_change',
  'parcel_lost',
  'parcel_lost_reversed',
  'missing_found',
  'missing_damaged',
  'missing_written_off',
] as const;

/** Every reason a stock movement can carry. */
export const STOCK_REASONS = [...MANUAL_STOCK_REASONS, ...EVENT_STOCK_REASONS] as const;

/** One of {@link STOCK_REASONS}. */
export type StockReason = (typeof STOCK_REASONS)[number];
