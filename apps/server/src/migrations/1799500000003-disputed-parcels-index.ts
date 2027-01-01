import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DisputedParcelsIndex1799500000003 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "parcel_disputed"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "parcel_disputed" ON "parcel" ("businessId", "carrierAccountId") WHERE "disputedAt" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "parcel_disputed"`);
  }
}
