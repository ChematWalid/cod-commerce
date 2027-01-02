import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class CountedShipments1800400000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inventory_movement" ADD "countedShipments" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'CountedShipments1800400000000',
      lost: 'what members answered about shipments while counting',
      when: ['"inventory_movement" WHERE "countedShipments" IS NOT NULL'],
    });
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP COLUMN "countedShipments"`);
  }
}
