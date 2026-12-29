import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Compensations1799700000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" DROP CONSTRAINT "CHK_carrier_charge_entry_about"`);
    await queryRunner.query(
      `ALTER TABLE "carrier_charge_entry" ADD CONSTRAINT "CHK_carrier_charge_entry_about" CHECK ("kind" NOT IN ('undo', 'fee-reversed', 'fee-correction', 'payout-owed-back-correction', 'compensation-correction') OR "aboutEntryId" IS NOT NULL)`,
    );
    await queryRunner.query(
      `ALTER TABLE "carrier_charge_entry" ADD CONSTRAINT "CHK_carrier_charge_entry_due_entry" CHECK ("kind" NOT IN ('compensation-returned', 'compensation-correction') OR "dueEntryId" IS NOT NULL)`,
    );
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_charge_entry_due_entry_once" ON "carrier_charge_entry" ("businessId", "dueEntryId") WHERE "dueEntryId" IS NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "finance_due" ADD CONSTRAINT "CHK_finance_due_parcel" CHECK ("kind" <> 'carrier-compensation' OR ("parcelId" IS NOT NULL AND "carrierAccountId" IS NOT NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "finance_due" DROP CONSTRAINT "CHK_finance_due_parcel"`);
    await queryRunner.query(`DROP INDEX "carrier_charge_entry_due_entry_once"`);
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" DROP CONSTRAINT "CHK_carrier_charge_entry_due_entry"`);
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" DROP CONSTRAINT "CHK_carrier_charge_entry_about"`);
    await queryRunner.query(
      `ALTER TABLE "carrier_charge_entry" ADD CONSTRAINT "CHK_carrier_charge_entry_about" CHECK ("kind" NOT IN ('undo', 'fee-reversed', 'fee-correction', 'payout-owed-back-correction') OR "aboutEntryId" IS NOT NULL)`,
    );
  }
}
