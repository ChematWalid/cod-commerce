import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AlreadyPaid1799460000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" ADD "isAlreadyPaid" boolean NOT NULL DEFAULT false, ADD CONSTRAINT "CHK_inventory_movement_already_paid" CHECK (NOT "isAlreadyPaid" OR ("reason" = 'received' AND "direction" = 'in' AND COALESCE("unitCost", 0) > 0)) NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_already_paid", DROP COLUMN "isAlreadyPaid"`,
    );
  }
}
