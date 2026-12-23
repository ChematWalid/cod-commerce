import type { PartitionPolicy } from '@cod/plugin-platform-partitions';
import type { PartitionedTableSchema } from '@cod/shared';
import {
  PARCEL_EVENT_ARCHIVE_PENDING_REASON,
  PARCEL_EVENT_PREMAKE_MONTHS,
  PARCEL_EVENT_RETAIN_MONTHS,
  PARCEL_EVENT_TABLE,
} from '../domain/constants';

/** `parcel_event`, monthly range partitions on `recordedAt`. The migration `tracking` holds a literal copy. */
export const PARCEL_EVENT_SCHEMA: PartitionedTableSchema = {
  table: PARCEL_EVENT_TABLE,
  column: 'recordedAt',
  createSql: `CREATE TABLE "parcel_event" (
    "businessId" bigint NOT NULL,
    "storeId" bigint,
    "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "id" bigint NOT NULL,
    "parcelId" bigint NOT NULL,
    "codOrderId" bigint NOT NULL,
    "kind" text NOT NULL,
    "status" text,
    "rawStatus" text,
    "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "source" text NOT NULL,
    "actorId" integer,
    "note" text,
    "driverPhone" text,
    CONSTRAINT "CHK_parcel_event_store" CHECK ("storeId" IS NOT NULL),
    PRIMARY KEY ("recordedAt", "id")
  ) PARTITION BY RANGE ("recordedAt");
  CREATE INDEX "IDX_parcel_event_parcel_time" ON "parcel_event" ("businessId", "parcelId", "recordedAt")`,
};

/** Retention: an expired partition is kept until the ADR 0016 archive exists. */
export const parcelEventPartitionPolicy: PartitionPolicy = {
  table: PARCEL_EVENT_TABLE,
  column: 'recordedAt',
  interval: 'month',
  premake: PARCEL_EVENT_PREMAKE_MONTHS,
  retain: PARCEL_EVENT_RETAIN_MONTHS,
  keepIf: () => Promise.resolve(PARCEL_EVENT_ARCHIVE_PENDING_REASON),
};
