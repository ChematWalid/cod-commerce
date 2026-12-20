import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S5 (D4500, D4504, D4505, D4506, D4516): the spam tables and two `intake_hold` columns.
 * - `spam_settings`: one row per store (protection level, daily summary time and timezone, last summary day).
 * - `spam_block`, `spam_trusted_device`, `spam_allowed_phone`: business-wide (`storeId` null), one row per business
 *   and phone or device key, a CHECK keeping `storeId` null.
 * - `intake_hold` indexes on (businessId, deviceId) for the device review and reopen, and (businessId, expiresAt) for
 *   the expiry filter and purge.
 * - `intake_hold.reasonParams` (the facts behind each reason) and `intake_hold.device` (the weighed device, no raw IP
 *   or user agent): nullable without a default, so held rows written before stay as they are and no table is rewritten.
 * Not partitioned (ADR 0016).
 */
export class Spam1795900000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "spam_settings" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "level" text NOT NULL, "summaryEnabled" boolean NOT NULL, "summaryTime" text NOT NULL, "timezone" text NOT NULL, "lastSummaryOn" date, CONSTRAINT "CHK_spam_settings_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_8048dcdac00e18cb42314dece15" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_3317d3b9c4f781eef3fad5f300" ON "spam_settings" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_ea41987fd2a612bd825768eb6f" ON "spam_settings" ("businessId", "storeId") `, undefined);
        await queryRunner.query(`CREATE TABLE "spam_block" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "kind" text NOT NULL, "value" text NOT NULL, "reason" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_spam_block_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "PK_c05fd9587708260684cd52c3f7e" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_ef937306894491281531301639" ON "spam_block" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_1166d6ffe62825b5dd7b4f830f" ON "spam_block" ("businessId", "kind", "value") `, undefined);
        await queryRunner.query(`CREATE TABLE "spam_trusted_device" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "deviceKey" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_spam_trusted_device_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "PK_8d9f1159717dd7e0395977035b2" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_c2f7b2e9bc0ac2b717d7e6b1c7" ON "spam_trusted_device" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_4b1eb71996403e06a365a76211" ON "spam_trusted_device" ("businessId", "deviceKey") `, undefined);
        await queryRunner.query(`CREATE TABLE "spam_allowed_phone" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "phoneE164" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_spam_allowed_phone_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "PK_b228ef20ab81bd908b04cd5efba" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_8f5d0e8b8f67080873fe1f9355" ON "spam_allowed_phone" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_a71aa1748d8a2e7941ecf3d8e2" ON "spam_allowed_phone" ("businessId", "phoneE164") `, undefined);
        await queryRunner.query(`ALTER TABLE "intake_hold" ADD "reasonParams" jsonb`, undefined);
        await queryRunner.query(`ALTER TABLE "intake_hold" ADD "device" jsonb`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_61ed904d61f3d2d6e7e8917e8f" ON "intake_hold" ("businessId", "deviceId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_2d535a839dca87f342245fa488" ON "intake_hold" ("businessId", "expiresAt") `, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_2d535a839dca87f342245fa488"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_61ed904d61f3d2d6e7e8917e8f"`, undefined);
        await queryRunner.query(`ALTER TABLE "intake_hold" DROP COLUMN "device"`, undefined);
        await queryRunner.query(`ALTER TABLE "intake_hold" DROP COLUMN "reasonParams"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_a71aa1748d8a2e7941ecf3d8e2"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_8f5d0e8b8f67080873fe1f9355"`, undefined);
        await queryRunner.query(`DROP TABLE "spam_allowed_phone"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_4b1eb71996403e06a365a76211"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_c2f7b2e9bc0ac2b717d7e6b1c7"`, undefined);
        await queryRunner.query(`DROP TABLE "spam_trusted_device"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_1166d6ffe62825b5dd7b4f830f"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_ef937306894491281531301639"`, undefined);
        await queryRunner.query(`DROP TABLE "spam_block"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_ea41987fd2a612bd825768eb6f"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_3317d3b9c4f781eef3fad5f300"`, undefined);
        await queryRunner.query(`DROP TABLE "spam_settings"`, undefined);
   }

}
