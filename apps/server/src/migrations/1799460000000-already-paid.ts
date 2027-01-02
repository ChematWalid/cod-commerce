import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class AlreadyPaid1799460000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" ADD "isAlreadyPaid" boolean NOT NULL DEFAULT false, ADD CONSTRAINT "CHK_inventory_movement_already_paid" CHECK (NOT "isAlreadyPaid" OR ("reason" = 'received' AND "direction" = 'in' AND COALESCE("unitCost", 0) > 0)) NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'AlreadyPaid1799460000000',
      lost: 'which received goods were already paid',
      when: ['"inventory_movement" WHERE "isAlreadyPaid"'],
    });
    await queryRunner.query(
      `ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_already_paid", DROP COLUMN "isAlreadyPaid"`,
    );
  }
}
