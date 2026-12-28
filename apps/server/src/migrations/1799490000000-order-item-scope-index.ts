import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderItemScopeIndex1799490000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "cod_order_item_scope"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX CONCURRENTLY "cod_order_item_scope" ON "cod_order_item" ("businessId", "storeId", "id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "cod_order_item_scope"`);
  }
}
