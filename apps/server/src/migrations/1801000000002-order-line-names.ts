import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class OrderLineNames1801000000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order_item" ADD "variantName" text`);
    await queryRunner.query(`ALTER TABLE "cod_order_item_component" ADD "variantName" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'OrderLineNames1801000000002',
      lost: 'the names products were ordered with',
      when: [
        '"cod_order_item" WHERE "variantName" IS NOT NULL',
        '"cod_order_item_component" WHERE "variantName" IS NOT NULL',
      ],
    });
    await queryRunner.query(`ALTER TABLE "cod_order_item_component" DROP COLUMN "variantName"`);
    await queryRunner.query(`ALTER TABLE "cod_order_item" DROP COLUMN "variantName"`);
  }
}
