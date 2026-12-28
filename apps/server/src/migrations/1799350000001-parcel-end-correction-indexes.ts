import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ParcelEndCorrectionIndexes1799350000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "parcel_next_check"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "parcel_next_check" ON "parcel" ("businessId", "carrierAccountId", "nextCheckAt") WHERE "state" = 'dispatched' AND "carrierDeletedAt" IS NULL AND "checksStoppedAt" IS NULL`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "parcel_due_check"`);
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_undelivered"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "return_record_undelivered" ON "return_record" ("businessId", "codOrderId") WHERE "kind" = 'undelivered' AND NOT "state" IN ('void', 'reversed')`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "return_record_exchange"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "return_record_exchange" ON "return_record" ("businessId", "exchangeOrderId") WHERE "exchangeOrderId" IS NOT NULL AND "state" <> 'reversed'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "return_record_exchange"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "return_record_exchange" ON "return_record" ("businessId", "exchangeOrderId") WHERE "exchangeOrderId" IS NOT NULL`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "return_record_undelivered"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "return_record_undelivered" ON "return_record" ("businessId", "codOrderId") WHERE "kind" = 'undelivered' AND "state" <> 'void'`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "parcel_next_check"`);
    await queryRunner.query(
      `CREATE INDEX "parcel_due_check" ON "parcel" ("businessId", "carrierAccountId", "nextCheckAt") WHERE "state" = 'dispatched' AND "trackingStatus" NOT IN ('delivered', 'returned') AND "carrierDeletedAt" IS NULL`,
    );
  }
}
