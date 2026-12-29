import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PayoutState1799500000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cod_order" ADD CONSTRAINT "CHK_cod_order_payout_state" CHECK ("payoutState" IN ('paid', 'withdrawn')) NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order" DROP CONSTRAINT "CHK_cod_order_payout_state"`);
  }
}
