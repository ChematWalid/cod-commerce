import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class CarrierCharges1799300000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "carrier_charge_entry" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "carrierAccountId" bigint NOT NULL, "kind" text NOT NULL, "amount" bigint NOT NULL, "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL, "codOrderId" bigint, "parcelId" bigint, "collectionId" bigint, "coverageId" bigint, "dueEntryId" bigint, "aboutEntryId" bigint, "note" text, "actorId" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_carrier_charge_entry_amount" CHECK ("amount" <> 0), CONSTRAINT "CHK_carrier_charge_entry_about" CHECK ("kind" NOT IN ('undo', 'fee-reversed', 'fee-correction') OR "aboutEntryId" IS NOT NULL), CONSTRAINT "CHK_carrier_charge_entry_coverage" CHECK ("kind" <> 'payout-owed-back' OR "coverageId" IS NOT NULL), CONSTRAINT "PK_f8f6a8b2f216a520f9485df5ad9" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_36b8f7104aeb206b21ab65b6b1" ON "carrier_charge_entry" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "carrier_charge_entry_about" ON "carrier_charge_entry" ("businessId", "aboutEntryId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_charge_entry_undo_once" ON "carrier_charge_entry" ("businessId", "aboutEntryId") WHERE "kind" = 'undo'`);
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_charge_entry_reversal_once" ON "carrier_charge_entry" ("businessId", "aboutEntryId") WHERE "kind" = 'fee-reversed'`);
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_charge_entry_owed_back_once" ON "carrier_charge_entry" ("businessId", "coverageId") WHERE "kind" = 'payout-owed-back'`);
    await queryRunner.query(`CREATE INDEX "carrier_charge_entry_open" ON "carrier_charge_entry" ("businessId", "carrierAccountId") INCLUDE ("amount")`);
    await queryRunner.query(`CREATE FUNCTION carrier_charge_entry_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'carrier_charge_entry is append-only';
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "carrier_charge_entry_append_only" BEFORE UPDATE OR DELETE ON "carrier_charge_entry"
    FOR EACH ROW EXECUTE FUNCTION carrier_charge_entry_append_only()`);
    await queryRunner.query(`CREATE TABLE "finance_settings" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "returnFee" integer NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_finance_settings_return_fee" CHECK ("returnFee" >= 0), CONSTRAINT "CHK_finance_settings_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "PK_c453ad0c4be72b0dd16a2973a5d" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_8f5684e6c55a81e8ed4af40f51" ON "finance_settings" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_settings_once" ON "finance_settings" ("businessId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'CarrierCharges1799300000000',
      lost: 'what carriers charged and the return fees businesses set',
      when: ['"carrier_charge_entry"', '"finance_settings" WHERE "returnFee" <> 200'],
    });
    await queryRunner.query(`DROP TABLE "finance_settings"`);
    await queryRunner.query(`DROP TABLE "carrier_charge_entry"`);
    await queryRunner.query(`DROP FUNCTION carrier_charge_entry_append_only()`);
  }
}
