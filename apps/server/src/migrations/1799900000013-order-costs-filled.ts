import type { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = ['goods_move', 'goods_out'] as const;

const checkedBy = async (queryRunner: QueryRunner, expression: string): Promise<void> => {
  for (const table of TABLES) {
    const check = `"CHK_${table}_cost"`;
    await queryRunner.query(
      `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS ${check}, ADD CONSTRAINT ${check} CHECK (${expression}) NOT VALID`,
    );
    await queryRunner.query(`ALTER TABLE "${table}" VALIDATE CONSTRAINT ${check}`);
  }
};

export class OrderCostsFilled1799900000013 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "goods_move" ADD COLUMN IF NOT EXISTS "costFilledAt" TIMESTAMP WITH TIME ZONE`,
    );
    await checkedBy(queryRunner, `"unitCost" >= 0`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "goods_move" WHERE "costFilledAt" IS NOT NULL) THEN
        RAISE EXCEPTION 'Cannot revert OrderCostsFilled1799900000013: the buy prices set on past orders would be lost';
      END IF;
    END $$`);
    await checkedBy(queryRunner, `"unitCost" IS NULL OR ("isCounted" AND "unitCost" >= 0)`);
    await queryRunner.query(`ALTER TABLE "goods_move" DROP COLUMN IF EXISTS "costFilledAt"`);
  }
}
