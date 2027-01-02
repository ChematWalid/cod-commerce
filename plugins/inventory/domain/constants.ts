import type { OutboxTopic, PermissionKey, StockReason, TrackingStatus } from '@cod/shared';

export const INVENTORY_MOVEMENT_TABLE = 'inventory_movement';
export const INVENTORY_MOVEMENT_PREMAKE_MONTHS = 3;
export const INVENTORY_MOVEMENT_RETAIN_MONTHS = 24;
export const INVENTORY_MOVEMENT_ARCHIVE_PENDING_REASON = 'inventory_movement has no archive yet';

export const AWAITING_PICKUP_STATUSES: readonly TrackingStatus[] = ['awaiting-validation', 'to-desk'];

export const LOCATIONS_PER_STORE_MAX = 50;
export const CONSOLIDATED_MOVES_AT_ONCE_MAX = 50;

export const INVENTORY_FAILURE_MAX_LENGTH = 200;

export const SEE_STOCK_KEY = 'inventory.stock.view' satisfies PermissionKey;

export const INVENTORY_METER_NAME = 'cod-platform';
export const INVENTORY_METRICS = {
  stockMovements: 'stock_movements_total',
  stockTransfers: 'stock_transfers_total',
  optionMoves: 'stock_option_moves_total',
  packagingLow: 'packaging_low_total',
  holdMismatches: 'inventory_hold_mismatch_items',
  soldOutChanged: 'sold_out_changed_total',
  removalsBlocked: 'inventory_removals_blocked_total',
  optionsRenamed: 'inventory_options_renamed_total',
  countAnswers: 'inventory_count_answers_total',
  sheetRows: 'stock_sheet_rows_total',
  sheetDuration: 'stock_sheet_duration_seconds',
} as const;
export const INVENTORY_SPANS = {
  transfer: 'inventory.transfer',
  consolidate: 'inventory.consolidate',
  moveToOption: 'inventory.move_to_option',
  sync: 'inventory.sync',
  sheet: 'inventory.sheet',
} as const;
export const SHEET_DURATION_BUCKETS_S = [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 20, 30];

export const HOLD_CHECK_TASK_ID = 'inventory-hold-check';
export const HOLD_CHECK_SCHEDULE = '0 4 * * *';
export const HOLD_CHECK_TIMEOUT_MS = 600_000;
export const HOLD_CHECK_GIVES_UP_AFTER_MS = HOLD_CHECK_TIMEOUT_MS - 10_000;
export const HOLD_CHECK_STORES_PER_PAGE = 100;
export const HOLD_MISMATCHES_NAMED = 100;
export const HOLD_MISMATCHES_NAMED_PER_STORE = 20;
export const HOLD_FAILURES_NAMED = 100;

export const STOCK_EVENT_TOPICS = [
  'order.fulfilment_changed',
  'order.canceled',
  'order.delivered',
  'order.returned',
  'order.dispatched',
  'parcel.status_changed',
  'parcel.end_corrected',
] as const satisfies readonly OutboxTopic[];

export const STOCK_LOST_REASONS = [
  'theft_or_loss',
  'promotion_or_gift',
  'damaged',
] as const satisfies readonly StockReason[];
