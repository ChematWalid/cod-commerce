import type { PartitionPolicy } from '@cod/plugin-platform-partitions';
import { type PartitionedTableSchema, STOCK_REASONS } from '@cod/shared';
import {
  INVENTORY_MOVEMENT_ARCHIVE_PENDING_REASON,
  INVENTORY_MOVEMENT_PREMAKE_MONTHS,
  INVENTORY_MOVEMENT_RETAIN_MONTHS,
  INVENTORY_MOVEMENT_TABLE,
} from '../domain/constants';

const RETIRED_REASONS = ['never_sent_after_count'];
const REASON_LIST = [...STOCK_REASONS, ...RETIRED_REASONS].map((reason) => `'${reason}'`).join(', ');

/** The partitioned stock journal, for the servers and test suites that create it. */
export const INVENTORY_MOVEMENT_SCHEMA: PartitionedTableSchema = {
  table: INVENTORY_MOVEMENT_TABLE,
  column: 'recordedAt',
  createSql: `CREATE TABLE "inventory_movement" (
    "businessId" bigint NOT NULL,
    "storeId" bigint,
    "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "id" bigint NOT NULL,
    "variantId" integer,
    "productId" integer,
    "itemName" text NOT NULL,
    "itemSku" text,
    "bucket" text NOT NULL,
    "direction" text NOT NULL,
    "quantity" integer NOT NULL,
    "reason" text NOT NULL,
    "unitCost" integer,
    "previousUnitCost" integer,
    "note" text,
    "actorId" integer,
    "codOrderId" bigint,
    "parcelId" bigint,
    "returnId" bigint,
    "endId" bigint,
    "isAlreadyPaid" boolean NOT NULL DEFAULT false,
    "locationId" bigint,
    "closedLocationId" bigint,
    "transferId" bigint,
    "packagingId" bigint,
    "countedShipments" jsonb,
    "shelfCounts" integer,
    "correctsMovementId" bigint,
    "correctedUnits" integer,
    "costFilledAt" TIMESTAMP WITH TIME ZONE,
    CONSTRAINT "CHK_inventory_movement_store" CHECK ("storeId" IS NOT NULL),
    CONSTRAINT "CHK_inventory_movement_item" CHECK (
      num_nonnulls("variantId", "productId", "itemSku") = CASE WHEN "packagingId" IS NULL THEN 3 ELSE 0 END
    ),
    CONSTRAINT "CHK_inventory_movement_bucket" CHECK ("bucket" IN ('shelf', 'damaged', 'carrier')),
    CONSTRAINT "CHK_inventory_movement_direction" CHECK ("direction" IN ('in', 'out', 'none')),
    CONSTRAINT "CHK_inventory_movement_reason" CHECK ("reason" IN (${REASON_LIST})),
    CONSTRAINT "CHK_inventory_movement_cost" CHECK ("unitCost" >= 0),
    CONSTRAINT "CHK_inventory_movement_previous_cost" CHECK ("previousUnitCost" >= 0),
    CONSTRAINT "CHK_inventory_movement_quantity" CHECK (
      ("quantity" = 0 AND "direction" = 'none')
      OR ("quantity" > 0 AND ("direction" <> 'none' OR "bucket" = 'carrier'))
    ),
    CONSTRAINT "CHK_inventory_movement_already_paid" CHECK (
      NOT "isAlreadyPaid" OR ("reason" = 'received' AND "direction" = 'in' AND COALESCE("unitCost", 0) > 0)
    ),
    CONSTRAINT "CHK_inventory_movement_transfer" CHECK (
      ("reason" IN ('transfer', 'moved_to_option')) = ("transferId" IS NOT NULL)
      AND ("reason" <> 'transfer' OR "locationId" IS NOT NULL)
    ),
    CONSTRAINT "CHK_inventory_movement_corrects" CHECK (
      num_nonnulls("correctsMovementId", "correctedUnits") = CASE WHEN "reason" = 'entry_corrected' THEN 2 ELSE 0 END
      AND "correctedUnits" <> 0 AND "quantity" IN (0, abs("correctedUnits"))
    ),
    PRIMARY KEY ("recordedAt", "id")
  ) PARTITION BY RANGE ("recordedAt");
  CREATE INDEX "IDX_inventory_movement_store_time" ON "inventory_movement" ("businessId", "storeId", "recordedAt");
  CREATE INDEX "IDX_inventory_movement_variant_time" ON "inventory_movement" ("businessId", "variantId", "recordedAt");
  CREATE INDEX "IDX_inventory_movement_reason_time" ON "inventory_movement" ("businessId", "storeId", "reason", "recordedAt");
  CREATE INDEX "IDX_inventory_movement_location_time" ON "inventory_movement" ("businessId", "storeId", "locationId", "recordedAt");
  CREATE INDEX "IDX_inventory_movement_order" ON "inventory_movement" ("businessId", "codOrderId") WHERE "codOrderId" IS NOT NULL;
  CREATE INDEX "IDX_inventory_movement_corrects" ON "inventory_movement" ("businessId", "storeId", "correctsMovementId") WHERE "correctsMovementId" IS NOT NULL`,
};

export const inventoryMovementPartitionPolicy: PartitionPolicy = {
  table: INVENTORY_MOVEMENT_TABLE,
  column: 'recordedAt',
  interval: 'month',
  premake: INVENTORY_MOVEMENT_PREMAKE_MONTHS,
  retain: INVENTORY_MOVEMENT_RETAIN_MONTHS,
  keepIf: () => Promise.resolve(INVENTORY_MOVEMENT_ARCHIVE_PENDING_REASON),
};
