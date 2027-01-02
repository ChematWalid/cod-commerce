import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const TABLES = ['inventory_movement', 'packaging_use', 'goods_out'] as const;

export class MissingPricesFilled1800800000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD "costFilledAt" TIMESTAMP WITH TIME ZONE`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'MissingPricesFilled1800800000000',
      lost: 'when the missing buy prices were set',
      when: TABLES.map((table) => `"${table}" WHERE "costFilledAt" IS NOT NULL`),
    });
    for (const table of TABLES) await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "costFilledAt"`);
  }
}
