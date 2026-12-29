import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PackStockSetting1799700000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "catalog_product_settings" ALTER COLUMN "allowOutOfStockOrders" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalog_product_settings" ALTER COLUMN "allowOutOfStockOrders" SET NOT NULL`);
  }
}
