import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ReturnItemComponent1799500000004 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "return_record_item" ADD COLUMN IF NOT EXISTS "componentId" bigint`);
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_item_plain"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "return_record_item_plain" ON "return_record_item" ("businessId", "returnId", "itemId") WHERE "componentId" IS NULL`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_item_packed"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "return_record_item_packed" ON "return_record_item" ("businessId", "returnId", "componentId") WHERE "componentId" IS NOT NULL`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_item_line"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE UNIQUE INDEX "return_record_item_line" ON "return_record_item" ("businessId", "returnId", "itemId")`,
    );
    await queryRunner.query(`DROP INDEX "return_record_item_packed"`);
    await queryRunner.query(`DROP INDEX "return_record_item_plain"`);
    await queryRunner.query(`ALTER TABLE "return_record_item" DROP COLUMN "componentId"`);
  }
}
