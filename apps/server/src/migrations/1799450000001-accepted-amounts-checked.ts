import type { MigrationInterface, QueryRunner } from 'typeorm';

const CHECKS = [
  ['return_record_item', 'CHK_return_record_item_refused'],
  ['cod_order_item', 'CHK_cod_order_item_accepted'],
  ['cod_order', 'CHK_cod_order_accepted_total'],
  ['cod_order', 'CHK_cod_order_returned_cash'],
] as const;

export class AcceptedAmountsChecked1799450000001 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, check] of CHECKS) {
      await queryRunner.query(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${check}"`);
    }
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }
}
