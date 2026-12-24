import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The index of the unconfirmed parcels' two lookups (issue 662), built without blocking writes. A failed concurrent
 * build leaves an invalid index behind, so one of that name goes first. TypeORM reverts inside a transaction, so `down`
 * cannot be concurrent.
 */
export class ParcelUnconfirmedIndex1798600000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "parcel_unconfirmed"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "parcel_unconfirmed" ON "parcel" ("businessId", "carrierAccountId", "lookupAt") WHERE "state" = 'failed' AND "callStartedAt" IS NOT NULL AND "trackingNumber" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "parcel_unconfirmed"`);
  }
}
