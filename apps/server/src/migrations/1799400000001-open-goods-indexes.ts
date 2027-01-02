import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OpenGoodsIndexes1799400000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "cod_order_goods_open"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "cod_order_goods_open" ON "cod_order" ("businessId", "storeId", "id") WHERE "goodsSettledAt" IS NULL AND "lostAt" IS NULL AND "status" NOT IN ('Cancelled', 'Pending', 'Scheduled') AND ("returnedAt" IS NOT NULL OR ("deliveredAt" IS NULL AND "status" <> 'Delivered'))`,
    );
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "goods_back_missing"`);
    await queryRunner.query(
      `CREATE INDEX CONCURRENTLY "goods_back_missing" ON "goods_back" ("businessId", "storeId", "missingSince", "id") WHERE "missingQty" > 0 AND "reversedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "goods_back_missing"`);
    await queryRunner.query(
      `CREATE INDEX "goods_back_missing" ON "goods_back" ("businessId", "storeId", "missingSince", "id") WHERE "missingQty" > 0`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "cod_order_goods_open"`);
  }
}
