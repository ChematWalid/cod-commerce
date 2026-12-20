import type { PartitionPolicy } from '@cod/plugin-platform-partitions';
import type { PartitionedTableSchema } from '@cod/shared';
import {
  ORDER_EVENT_ARCHIVE_PENDING_REASON,
  ORDER_EVENT_PREMAKE_MONTHS,
  ORDER_EVENT_RETAIN_MONTHS,
  ORDER_EVENT_TABLE,
} from '../domain/constants';

/**
 * `order_event`, monthly range partitions on `occurredAt` with the key in the primary key (D4103, ADR 0016 §3). The
 * index serves one order's timeline. The migration `order-ops` holds a literal copy of this SQL.
 */
export const ORDER_EVENT_SCHEMA: PartitionedTableSchema = {
  table: ORDER_EVENT_TABLE,
  column: 'occurredAt',
  createSql: `CREATE TABLE "order_event" (
    "businessId" bigint NOT NULL,
    "storeId" bigint,
    "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "id" bigint NOT NULL,
    "codOrderId" bigint NOT NULL,
    "kind" text NOT NULL,
    "from" text,
    "to" text,
    "actorId" integer,
    "actorKind" text NOT NULL,
    "payload" jsonb,
    CONSTRAINT "CHK_order_event_store" CHECK ("storeId" IS NOT NULL),
    PRIMARY KEY ("occurredAt", "id")
  ) PARTITION BY RANGE ("occurredAt");
  CREATE INDEX "IDX_order_event_order_time" ON "order_event" ("businessId", "codOrderId", "occurredAt")`,
};

/**
 * Retention of `order_event`: monthly partitions, three made ahead, 24 months hot. An expired partition is kept, and
 * reported, until the ADR 0016 archive exists: the timeline is exported before it is dropped, never dropped unarchived.
 */
export const orderEventPartitionPolicy: PartitionPolicy = {
  table: ORDER_EVENT_TABLE,
  column: 'occurredAt',
  interval: 'month',
  premake: ORDER_EVENT_PREMAKE_MONTHS,
  retain: ORDER_EVENT_RETAIN_MONTHS,
  keepIf: () => Promise.resolve(ORDER_EVENT_ARCHIVE_PENDING_REASON),
};
