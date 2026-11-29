import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P3.S4b (D3417, D3475, D3483): visitor tracking. `visitor_session` holds one row per business, store and device (the
 * flush upsert's conflict target), with the 90-day purge's `(businessId, lastSeenAt)` index. `visitor_event` is
 * partitioned by day on `occurredAt`, its primary key the range column and the beacon stream entry id; the SQL below
 * is a literal copy of `VISITOR_EVENT_SCHEMA` (plugins/order-intake).
 * Partitions come from the maintenance the migrate role runs after migrations.
 */
export class Visitors1795800000003 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "visitor_session" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "deviceId" uuid NOT NULL, "firstSeenAt" TIMESTAMP WITH TIME ZONE NOT NULL, "lastSeenAt" TIMESTAMP WITH TIME ZONE NOT NULL, "landingPath" text NOT NULL, "referrer" text, "attribution" jsonb, CONSTRAINT "CHK_visitor_session_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_6de6c1319f8328f7a718bebf072" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_d95c9c6d31fce8e45c1f600c1e" ON "visitor_session" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_4256be57814abbc244719fcdf1" ON "visitor_session" ("businessId", "lastSeenAt") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_b412499e477b7ed8478437033b" ON "visitor_session" ("businessId", "storeId", "deviceId") `, undefined);
        await queryRunner.query(`CREATE TABLE "visitor_event" (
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
  CREATE INDEX "IDX_visitor_event_store_time" ON "visitor_event" ("businessId", "storeId", "occurredAt")`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "visitor_event"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_b412499e477b7ed8478437033b"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_4256be57814abbc244719fcdf1"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_d95c9c6d31fce8e45c1f600c1e"`, undefined);
        await queryRunner.query(`DROP TABLE "visitor_session"`, undefined);
   }

}
