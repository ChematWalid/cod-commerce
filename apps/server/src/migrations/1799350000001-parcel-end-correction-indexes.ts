import type { MigrationInterface, QueryRunner } from 'typeorm';

const RETURN_INDEXES = [
  {
    name: 'return_record_live_undelivered',
    definition: `("businessId", "codOrderId") WHERE "kind" = 'undelivered' AND NOT "state" IN ('void', 'reversed')`,
    before: {
      name: 'return_record_undelivered',
      definition: `("businessId", "codOrderId") WHERE "kind" = 'undelivered' AND "state" <> 'void'`,
    },
  },
  {
    name: 'return_record_live_exchange',
    definition: `("businessId", "exchangeOrderId") WHERE "exchangeOrderId" IS NOT NULL AND "state" <> 'reversed'`,
    before: {
      name: 'return_record_exchange',
      definition: `("businessId", "exchangeOrderId") WHERE "exchangeOrderId" IS NOT NULL`,
    },
  },
] as const;

export class ParcelEndCorrectionIndexes1799350000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "parcel_next_check"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "parcel_next_check" ON "parcel" ("businessId", "carrierAccountId", "nextCheckAt") WHERE "state" = 'dispatched' AND "carrierDeletedAt" IS NULL AND "checksStoppedAt" IS NULL`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "parcel_due_check"`);
    for (const { name, before, definition } of RETURN_INDEXES) {
      await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
      await queryRunner.query(`CREATE UNIQUE INDEX CONCURRENTLY "${name}" ON "return_record" ${definition}`);
      await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${before.name}"`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const { name, before } of RETURN_INDEXES) {
      await queryRunner.query(`CREATE UNIQUE INDEX "${before.name}" ON "return_record" ${before.definition}`);
      await queryRunner.query(`DROP INDEX IF EXISTS "${name}"`);
    }
    await queryRunner.query(`DROP INDEX IF EXISTS "parcel_next_check"`);
    await queryRunner.query(
      `CREATE INDEX "parcel_due_check" ON "parcel" ("businessId", "carrierAccountId", "nextCheckAt") WHERE "state" = 'dispatched' AND "trackingStatus" NOT IN ('delivered', 'returned') AND "carrierDeletedAt" IS NULL`,
    );
  }
}
