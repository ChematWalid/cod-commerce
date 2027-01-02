import type { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = ['inventory_movement', 'packaging_use', 'goods_out'] as const;

export class MissingPricesFilled1800600000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD "costFilledAt" TIMESTAMP WITH TIME ZONE`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(`DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM "${table}" WHERE "costFilledAt" IS NOT NULL) THEN
          RAISE EXCEPTION 'Cannot revert MissingPricesFilled1800600000000: when the missing buy prices were set would be lost';
        END IF;
      END $$`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "costFilledAt"`);
    }
  }
}
