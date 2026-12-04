import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S1 (D4100, D4103, D4113): the order-ops tables.
 * - `cancel_reason`, `custom_status`, `order_settings`: per business (`storeId` null by check). A reason name is unique
 *   per business, a status name per business and kind, and a business has one settings row.
 * - `order_comment`: staff comments on one store's order, soft-deleted.
 * - `order_event`: the timeline, partitioned by month on `occurredAt`, its primary key the range column and the
 *   snowflake id; the SQL below is a literal copy of `ORDER_EVENT_SCHEMA` (plugins/order-ops).
 * Partitions come from the maintenance the migrate role runs after migrations.
 */
export class OrderOps1796000000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "cancel_reason" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "name" character varying(60) NOT NULL, "color" text NOT NULL, "askForNote" boolean NOT NULL DEFAULT false, "archived" boolean NOT NULL DEFAULT false, "sortOrder" integer NOT NULL DEFAULT '0', CONSTRAINT "CHK_cancel_reason_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_c0eddf848b1cb95b9b2b2d6d396" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_bedd86efb0dc725df89d663cd7" ON "cancel_reason" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_92fa23d36d176ac924814ef44c" ON "cancel_reason" ("businessId", "name") `, undefined);
        await queryRunner.query(`CREATE TABLE "custom_status" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "kind" text NOT NULL, "name" character varying(60) NOT NULL, "description" character varying(300) NOT NULL DEFAULT '', "color" text NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "baseState" text, CONSTRAINT "CHK_custom_status_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_e4f79c09029aaebac63adeeaf53" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_bf7078bea94ffd607f75944dcf" ON "custom_status" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_9cd2e37742addec057b44a8745" ON "custom_status" ("businessId", "kind", "name") `, undefined);
        await queryRunner.query(`CREATE TABLE "order_comment" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "authorId" integer NOT NULL, "body" character varying(2000) NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_order_comment_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_1bf9403b945229123a8493ad45c" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_470fb841a757399c8661c9c3c5" ON "order_comment" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_12a54376f26682a9c3ab181846" ON "order_comment" ("businessId", "codOrderId", "createdAt") `, undefined);
        await queryRunner.query(`CREATE TABLE "order_settings" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "requireCancelReason" boolean NOT NULL DEFAULT false, "useLabelStatuses" boolean NOT NULL DEFAULT false, "suggestedSeededAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_order_settings_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_c41729af5f41f5f42185ec59e89" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_e879051b6854e2b8c1a1ecbcbb" ON "order_settings" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_order_settings_business" ON "order_settings" ("businessId") `, undefined);
        await queryRunner.query(`CREATE TABLE "order_event" (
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
  CREATE INDEX "IDX_order_event_order_time" ON "order_event" ("businessId", "codOrderId", "occurredAt")`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "order_event"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."UQ_order_settings_business"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_e879051b6854e2b8c1a1ecbcbb"`, undefined);
        await queryRunner.query(`DROP TABLE "order_settings"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_12a54376f26682a9c3ab181846"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_470fb841a757399c8661c9c3c5"`, undefined);
        await queryRunner.query(`DROP TABLE "order_comment"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_9cd2e37742addec057b44a8745"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_bf7078bea94ffd607f75944dcf"`, undefined);
        await queryRunner.query(`DROP TABLE "custom_status"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_92fa23d36d176ac924814ef44c"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_bedd86efb0dc725df89d663cd7"`, undefined);
        await queryRunner.query(`DROP TABLE "cancel_reason"`, undefined);
   }

}
