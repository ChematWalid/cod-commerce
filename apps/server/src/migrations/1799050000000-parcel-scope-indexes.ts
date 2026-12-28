import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ParcelScopeIndexes1799050000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "parcel_scope"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "parcel_scope" ON "parcel" ("businessId", "storeId", "id")`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "carrier_account_scope"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "carrier_account_scope" ON "carrier_account" ("businessId", "id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "carrier_account_scope"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "parcel_scope"`);
  }
}
