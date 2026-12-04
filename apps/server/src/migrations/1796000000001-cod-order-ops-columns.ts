import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S1 (D4100, D4108, #354): what order-ops records on `cod_order`.
 * - `customStatusId`, `cancelReasonId`, `cancelNote`, `cancelSource`, `confirmedAt`: nullable without a default, so
 *   rows recorded before stay as they are and Postgres rewrites no table; `(businessId, cancelReasonId)` serves the
 *   per-reason order counts.
 * - `quoteHash` becomes nullable: an order a merchant places has no quote token. The claim index becomes partial
 *   (`WHERE "quoteHash" IS NOT NULL`), so a token is still claimed once per business and unclaimed orders never clash.
 * `down` restores `NOT NULL`, which fails while an order without a quote hash exists: delete those first.
 */
export class CodOrderOpsColumns1796000000001 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_3ebbebdf527c55e50ff390830d"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "customStatusId" bigint`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "cancelReasonId" bigint`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "cancelNote" text`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "cancelSource" text`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "confirmedAt" TIMESTAMP WITH TIME ZONE`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ALTER COLUMN "quoteHash" DROP NOT NULL`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_1d03f0bc67aafe7d86362cf4a4" ON "cod_order" ("businessId", "cancelReasonId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_e11fce65160bb5505e10d91289" ON "cod_order" ("businessId", "quoteHash") WHERE "quoteHash" IS NOT NULL`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_e11fce65160bb5505e10d91289"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_1d03f0bc67aafe7d86362cf4a4"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ALTER COLUMN "quoteHash" SET NOT NULL`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "confirmedAt"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "cancelSource"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "cancelNote"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "cancelReasonId"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "customStatusId"`, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_3ebbebdf527c55e50ff390830d" ON "cod_order" ("businessId", "quoteHash") `, undefined);
   }

}
