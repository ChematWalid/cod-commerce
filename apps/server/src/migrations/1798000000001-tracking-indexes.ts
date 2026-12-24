import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P5.S2: the tracking list's indexes on `cod_order`, built without blocking writes. A failed concurrent build leaves an
 * invalid index behind, so one of that name goes first. TypeORM reverts inside a transaction, so `down` cannot be
 * concurrent.
 */
export class TrackingIndexes1798000000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "cod_order_tracking_list"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "cod_order_tracking_list" ON "cod_order" ("businessId", "storeId", "dispatchedAt", "id") WHERE "trackingStatus" IS NOT NULL`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "cod_order_tracking_number"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "cod_order_tracking_number" ON "cod_order" ("businessId", "trackingNumber") WHERE "trackingNumber" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "cod_order_tracking_number"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "cod_order_tracking_list"`);
  }
}
