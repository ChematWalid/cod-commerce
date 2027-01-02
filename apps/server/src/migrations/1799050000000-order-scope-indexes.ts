import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderScopeIndexes1799050000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "parcel_scope"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "parcel_scope" ON "parcel" ("businessId", "storeId", "codOrderId", "id")`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_order_scope"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "return_record_order_scope" ON "return_record" ("businessId", "storeId", "codOrderId", "id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "return_record_order_scope"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "parcel_scope"`);
  }
}
