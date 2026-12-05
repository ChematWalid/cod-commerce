import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S6 (D4600, D4610 f, h): `spam_rule`, a store's spam rules. One row per rule of one store (a CHECK keeps
 * `storeId` set), its draft (`conditions` as jsonb) and its `position` in the store's evaluation order, indexed with
 * the business and store; no unique index on position, which is renumbered in one transaction. Not partitioned
 * (ADR 0016).
 */
export class SpamRules1795950000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "spam_rule" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "name" text NOT NULL, "enabled" boolean NOT NULL, "action" text NOT NULL, "conditions" jsonb NOT NULL, "position" integer NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_spam_rule_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_8278d21edea8f1c8eac941d5b10" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_3489cf0cd5fa57545d82a5570b" ON "spam_rule" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_dd4f7ffc773ae26b6c9a34e6f9" ON "spam_rule" ("businessId", "storeId", "position") `, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_dd4f7ffc773ae26b6c9a34e6f9"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_3489cf0cd5fa57545d82a5570b"`, undefined);
        await queryRunner.query(`DROP TABLE "spam_rule"`, undefined);
   }

}
