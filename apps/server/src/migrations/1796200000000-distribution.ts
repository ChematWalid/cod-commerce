import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S4 (D4403, D4405, D4406): what distribution records.
 * - `assignment_settings`: one business-wide row per business (mode, reclaim, hops, working hours, in-turn pointer).
 * - `assignment_rule`: a business's ordered exception rules; positions are renumbered, so not unique.
 * - `cod_order` assignment columns, nullable or with a constant default: metadata-only on Postgres 11+, no table
 *   rewrite. The open assignee index is built concurrently by `CodOrderOpenAssigneeIndex1796200000001` (ADR 0016 §5).
 */
export class Distribution1796200000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "assignment_rule" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "name" text NOT NULL, "enabled" boolean NOT NULL, "position" integer NOT NULL, "conditions" jsonb NOT NULL, "targetIds" bigint array NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_assignment_rule_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_c4cc990e5e2382ac7eeec949b57" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_c4396f0c0af1e72ebc7547242d" ON "assignment_rule" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "assignment_rule_position" ON "assignment_rule" ("businessId", "position") `, undefined);
        await queryRunner.query(`CREATE TABLE "assignment_settings" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "mode" text NOT NULL, "reclaimMinutes" integer, "maxHops" integer NOT NULL, "workingHours" jsonb NOT NULL, "turnPointer" bigint, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_assignment_settings_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_a17106ed8f6c9a2f77e6dfd1a8a" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_378a3993a5758db959504c2358" ON "assignment_settings" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "assignment_settings_business" ON "assignment_settings" ("businessId") `, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "assignedAt" TIMESTAMP WITH TIME ZONE`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "assignmentHops" integer NOT NULL DEFAULT '0'`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "assignmentFlagged" boolean NOT NULL DEFAULT false`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "lastTouchedAt" TIMESTAMP WITH TIME ZONE`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "lastTouchedById" integer`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "lastTouchedById"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "lastTouchedAt"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "assignmentFlagged"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "assignmentHops"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "assignedAt"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."assignment_settings_business"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_378a3993a5758db959504c2358"`, undefined);
        await queryRunner.query(`DROP TABLE "assignment_settings"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."assignment_rule_position"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_c4396f0c0af1e72ebc7547242d"`, undefined);
        await queryRunner.query(`DROP TABLE "assignment_rule"`, undefined);
   }

}
