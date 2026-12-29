import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OwedBackCorrections1799700000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" DROP CONSTRAINT "CHK_carrier_charge_entry_about"`);
    await queryRunner.query(
      `ALTER TABLE "carrier_charge_entry" ADD CONSTRAINT "CHK_carrier_charge_entry_about" CHECK ("kind" NOT IN ('undo', 'fee-reversed', 'fee-correction', 'payout-owed-back-correction') OR "aboutEntryId" IS NOT NULL)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" DROP CONSTRAINT "CHK_carrier_charge_entry_about"`);
    await queryRunner.query(
      `ALTER TABLE "carrier_charge_entry" ADD CONSTRAINT "CHK_carrier_charge_entry_about" CHECK ("kind" NOT IN ('undo', 'fee-reversed', 'fee-correction') OR "aboutEntryId" IS NOT NULL)`,
    );
  }
}
