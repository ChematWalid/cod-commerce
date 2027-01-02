import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderLineNames1801000000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order_item" ADD "variantName" text`);
    await queryRunner.query(`ALTER TABLE "cod_order_item_component" ADD "variantName" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order_item_component" DROP COLUMN "variantName"`);
    await queryRunner.query(`ALTER TABLE "cod_order_item" DROP COLUMN "variantName"`);
  }
}
