import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PackStockSettingCleared1799700000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "catalog_product_settings" settings SET "allowOutOfStockOrders" = NULL
       FROM "product" item WHERE item."id" = settings."productId" AND item."customFieldsType" = 'pack'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "catalog_product_settings" settings SET "allowOutOfStockOrders" = true
       FROM "product" item WHERE item."id" = settings."productId" AND item."customFieldsType" = 'pack' AND settings."allowOutOfStockOrders" IS NULL`,
    );
  }
}
