import type { MigrationInterface, QueryRunner } from 'typeorm';

/** P5.S5: the poll's index on `parcel`, built without blocking writes. */
export class ParcelPollingIndex1798400000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "parcel_due_check" ON "parcel" ("businessId", "carrierAccountId", "nextCheckAt") WHERE "state" = 'dispatched' AND "trackingStatus" NOT IN ('delivered', 'returned') AND "carrierDeletedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "parcel_due_check"`);
  }
}
