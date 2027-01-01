import type { MigrationInterface, QueryRunner } from 'typeorm';

const CHECK = 'CHK_cod_order_acceptance_version';
const INDEX = 'return_record_item_return';

export class AcceptanceVersionCheck1799700000003 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "cod_order" SET "acceptanceVersion" = "acceptanceId" WHERE "acceptanceId" IS NOT NULL AND "acceptanceVersion" IS DISTINCT FROM "acceptanceId"`,
    );
    await queryRunner.query(`ALTER TABLE "cod_order" DROP CONSTRAINT IF EXISTS "${CHECK}"`);
    await queryRunner.query(
      `ALTER TABLE "cod_order" ADD CONSTRAINT "${CHECK}" CHECK ("acceptanceId" IS NULL OR "acceptanceVersion" IS NOT DISTINCT FROM "acceptanceId") NOT VALID`,
    );
    await queryRunner.query(`ALTER TABLE "cod_order" VALIDATE CONSTRAINT "${CHECK}"`);
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${INDEX}"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "${INDEX}" ON "return_record_item" ("businessId", "returnId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "${INDEX}"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP CONSTRAINT IF EXISTS "${CHECK}"`);
  }
}
