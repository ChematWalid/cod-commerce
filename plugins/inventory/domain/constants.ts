import type { OutboxTopic } from '@cod/shared';

export const INVENTORY_MOVEMENT_TABLE = 'inventory_movement';
export const INVENTORY_MOVEMENT_PREMAKE_MONTHS = 3;
export const INVENTORY_MOVEMENT_RETAIN_MONTHS = 24;
export const INVENTORY_MOVEMENT_ARCHIVE_PENDING_REASON = 'inventory_movement has no archive yet';

export const FIRST_COUNT_NOTE = 'Initial inventory creation (batch)';

export const LOCATIONS_PER_STORE_MAX = 50;
export const CONSOLIDATED_MOVES_AT_ONCE_MAX = 50;

export const INVENTORY_METER_NAME = 'cod-platform';
export const INVENTORY_METRICS = {
  stockMovements: 'stock_movements_total',
  stockTransfers: 'stock_transfers_total',
} as const;
export const INVENTORY_SPANS = {
  transfer: 'inventory.transfer',
  consolidate: 'inventory.consolidate',
} as const;

export const STOCK_EVENT_TOPICS = [
  'order.fulfilment_changed',
  'order.canceled',
  'order.dispatched',
  'parcel.status_changed',
  'parcel.end_corrected',
] as const satisfies readonly OutboxTopic[];
