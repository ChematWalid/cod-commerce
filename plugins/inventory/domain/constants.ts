import type { OutboxTopic } from '@cod/shared';

export const INVENTORY_MOVEMENT_TABLE = 'inventory_movement';
export const INVENTORY_MOVEMENT_PREMAKE_MONTHS = 3;
export const INVENTORY_MOVEMENT_RETAIN_MONTHS = 24;
export const INVENTORY_MOVEMENT_ARCHIVE_PENDING_REASON = 'inventory_movement has no archive yet';

export const FIRST_COUNT_NOTE = 'Initial inventory creation (batch)';

export const INVENTORY_METER_NAME = 'cod-platform';
export const INVENTORY_METRICS = {
  stockMovements: 'stock_movements_total',
  stockEventsFailed: 'stock_events_failed_total',
} as const;

export const STOCK_EVENT_TOPICS = [
  'order.fulfilment_changed',
  'order.canceled',
  'order.dispatched',
] as const satisfies readonly OutboxTopic[];

export const RETURN_EVENT_TOPICS = ['return.processed'] as const satisfies readonly OutboxTopic[];
