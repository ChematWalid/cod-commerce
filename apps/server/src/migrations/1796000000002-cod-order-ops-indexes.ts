import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S1 (D4100, D4108, #354): the `cod_order` indexes of `CodOrderOpsColumns1796000000001`, built concurrently in a
 * migration of their own (ADR 0016 §5), so order intake keeps writing `cod_order` during the build.
 * - `(businessId, cancelReasonId)` serves the per-reason order counts.
 * - The quote-token claim becomes partial (`WHERE "quoteHash" IS NOT NULL`), so a token is still claimed once per
 *   business and orders without one never clash. The new index exists before the old one goes, so a claim is never
 *   unguarded.
 * Each build first drops an index of its name: a failed concurrent build leaves an invalid one behind, which would
 * make the rerun fail.
 * `down` runs plain statements: TypeORM reverts a migration inside a transaction whatever `transaction` says, and
 * `CONCURRENTLY` cannot run in one.
 */
export class CodOrderOpsIndexes1796000000002 implements MigrationInterface {
   transaction = false;

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "public"."IDX_1d03f0bc67aafe7d86362cf4a4"`, undefined);
        await queryRunner.query(`CREATE INDEX CONCURRENTLY "IDX_1d03f0bc67aafe7d86362cf4a4" ON "cod_order" ("businessId", "cancelReasonId") `, undefined);
        await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "public"."IDX_e11fce65160bb5505e10d91289"`, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX CONCURRENTLY "IDX_e11fce65160bb5505e10d91289" ON "cod_order" ("businessId", "quoteHash") WHERE "quoteHash" IS NOT NULL`, undefined);
        await queryRunner.query(`DROP INDEX CONCURRENTLY "public"."IDX_3ebbebdf527c55e50ff390830d"`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_3ebbebdf527c55e50ff390830d" ON "cod_order" ("businessId", "quoteHash") `, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_e11fce65160bb5505e10d91289"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_1d03f0bc67aafe7d86362cf4a4"`, undefined);
   }

}
