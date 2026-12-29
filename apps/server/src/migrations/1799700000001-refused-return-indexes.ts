import type { MigrationInterface, QueryRunner } from 'typeorm';

const CHECKS = [
  ['cod_order', 'CHK_cod_order_acceptance'],
  ['cod_order', 'CHK_cod_order_accepted_delivered'],
  ['cod_order', 'CHK_cod_order_cash_came_back'],
  ['return_record', 'CHK_return_record_kind'],
] as const;

export class RefusedReturnIndexes1799700000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, check] of CHECKS) {
      await queryRunner.query(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${check}"`);
    }
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_refused"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "return_record_refused" ON "return_record" ("businessId", "codOrderId") WHERE "kind" = 'refused' AND "state" = 'open'`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_in_progress_rebuilt"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "return_record_in_progress_rebuilt" ON "return_record" ("businessId", "codOrderId") WHERE "kind" <> 'refused' AND "state" IN ('planned', 'open')`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_in_progress"`);
    await queryRunner.query(`ALTER INDEX "return_record_in_progress_rebuilt" RENAME TO "return_record_in_progress"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "return_record_in_progress"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "return_record_in_progress" ON "return_record" ("businessId", "codOrderId") WHERE "state" IN ('planned', 'open')`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "return_record_refused"`);
  }
}
