import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CountedShipments1800400000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_movement" ADD "countedShipments" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP COLUMN "countedShipments"`);
  }
}
