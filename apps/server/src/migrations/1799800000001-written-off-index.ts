import type { MigrationInterface, QueryRunner } from 'typeorm';

const CHECKS = ['CHK_goods_back_moved', 'CHK_goods_back_missing_since'] as const;
const INDEX = 'goods_back_written_off';

export class WrittenOffIndex1799800000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const check of CHECKS) await queryRunner.query(`ALTER TABLE "goods_back" VALIDATE CONSTRAINT "${check}"`);
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${INDEX}"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "${INDEX}" ON "goods_back" ("businessId", "storeId", "missingSince", "id") WHERE "writtenOffQty" > 0 AND "reversedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "${INDEX}"`);
  }
}
