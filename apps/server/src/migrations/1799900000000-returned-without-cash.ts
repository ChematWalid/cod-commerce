import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const CHECK = 'CHK_cod_order_returned_cash';

const checkedBy = async (queryRunner: QueryRunner, expression: string): Promise<void> => {
  await queryRunner.query(
    `ALTER TABLE "cod_order" DROP CONSTRAINT IF EXISTS "${CHECK}", ADD CONSTRAINT "${CHECK}" CHECK (${expression}) NOT VALID`,
  );
  await queryRunner.query(`ALTER TABLE "cod_order" VALIDATE CONSTRAINT "${CHECK}"`);
};

export class ReturnedWithoutCash1799900000000 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await checkedBy(queryRunner, '"returnedCash" BETWEEN 0 AND "total"');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'ReturnedWithoutCash1799900000000',
      lost: 'which orders came back without any cash',
      when: ['"cod_order" WHERE "returnedCash" = 0'],
    });
    await checkedBy(queryRunner, '"returnedCash" > 0 AND "returnedCash" <= "total"');
  }
}
