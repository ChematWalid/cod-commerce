import type { PartitionPolicy } from '@cod/plugin-platform-partitions';
import type { PartitionedTableSchema } from '@cod/shared';
import {
  VISITOR_EVENT_PREMAKE_DAYS,
  VISITOR_EVENT_RETAIN_DAYS,
  VISITOR_EVENT_TABLE,
} from '../domain/visitor-constants';

/**
 * `visitor_event`, daily range partitions on `occurredAt` with the key in the primary key (D106, D3417). The stream
 * entry id completes the key, so the flush's `ON CONFLICT DO NOTHING` makes a re-run insert nothing. The migration
 * `visitors` holds a literal copy of this SQL.
 */
export const VISITOR_EVENT_SCHEMA: PartitionedTableSchema = {
  table: VISITOR_EVENT_TABLE,
  column: 'occurredAt',
  createSql: `CREATE TABLE "visitor_event" (
    "businessId" bigint NOT NULL,
    "storeId" bigint,
    "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "streamId" text NOT NULL,
    "kind" text NOT NULL,
    "deviceId" uuid NOT NULL,
    "path" text NOT NULL,
    "referrer" text,
    "attribution" jsonb,
    CONSTRAINT "CHK_visitor_event_store" CHECK ("storeId" IS NOT NULL),
    PRIMARY KEY ("occurredAt", "streamId")
  ) PARTITION BY RANGE ("occurredAt");
  CREATE INDEX "IDX_visitor_event_store_time" ON "visitor_event" ("businessId", "storeId", "occurredAt")`,
};

/** Retention of `visitor_event`: daily partitions, a week made ahead, dropped after 30 days. */
export const visitorEventPartitionPolicy: PartitionPolicy = {
  table: VISITOR_EVENT_TABLE,
  column: 'occurredAt',
  interval: 'day',
  premake: VISITOR_EVENT_PREMAKE_DAYS,
  retain: VISITOR_EVENT_RETAIN_DAYS,
};
