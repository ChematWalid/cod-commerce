import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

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

export class OrderCostsFilled1800300000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "goods_move" ADD COLUMN IF NOT EXISTS "costFilledAt" TIMESTAMP WITH TIME ZONE`,
    );
    await checkedBy(queryRunner, `"unitCost" >= 0`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'OrderCostsFilled1800300000001',
      lost: 'the buy prices set on past orders',
      when: ['"goods_move" WHERE "costFilledAt" IS NOT NULL'],
    });
    await checkedBy(queryRunner, `"unitCost" IS NULL OR ("isCounted" AND "unitCost" >= 0)`);
    await queryRunner.query(`ALTER TABLE "goods_move" DROP COLUMN IF EXISTS "costFilledAt"`);
  }
}
