import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S1 (D4100, D4108, #354): what order-ops records on `cod_order`.
 * - `customStatusId`, `cancelReasonId`, `cancelNote`, `cancelSource`, `confirmedAt`: nullable without a default, so
 *   rows recorded before stay as they are and Postgres rewrites no table.
 * - `quoteHash` becomes nullable: an order a merchant places has no quote token. The old claim index still allows any
 *   number of nulls, so it holds until the next migration replaces it.
 * The two indexes are built concurrently by `CodOrderOpsIndexes1796000000002` (ADR 0016 §5): a build here would hold
 * a lock that blocks order intake for its whole run.
 * `down` restores `NOT NULL`, which fails while an order without a quote hash exists: delete those first.
 */
export class CodOrderOpsColumns1796000000001 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "customStatusId" bigint`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "cancelReasonId" bigint`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "cancelNote" text`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "cancelSource" text`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "confirmedAt" TIMESTAMP WITH TIME ZONE`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ALTER COLUMN "quoteHash" DROP NOT NULL`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "cod_order" ALTER COLUMN "quoteHash" SET NOT NULL`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "confirmedAt"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "cancelSource"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "cancelNote"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "cancelReasonId"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "customStatusId"`, undefined);
   }

}
