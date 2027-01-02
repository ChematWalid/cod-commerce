import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class FinanceWallets1799200000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "wallet_transaction" (
    "businessId" bigint NOT NULL,
    "storeId" bigint,
    "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "id" bigint NOT NULL,
    "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "walletId" bigint NOT NULL,
    "type" text NOT NULL,
    "amount" bigint NOT NULL,
    "currency" text NOT NULL,
    "groupId" bigint,
    "codOrderId" bigint,
    "parcelId" bigint,
    "carrierAccountId" bigint,
    "itemType" text,
    "itemId" bigint,
    "itemName" text,
    "quantity" integer,
    "actorId" integer,
    "note" text,
    CONSTRAINT "CHK_wallet_transaction_amount" CHECK ("amount" <> 0),
    PRIMARY KEY ("recordedAt", "id")
  ) PARTITION BY RANGE ("recordedAt")`);
    await queryRunner.query(`CREATE INDEX "IDX_wallet_transaction_business_time" ON "wallet_transaction" ("businessId", "occurredAt", "id")`);
    await queryRunner.query(`CREATE INDEX "IDX_wallet_transaction_balance" ON "wallet_transaction" ("businessId", "walletId") INCLUDE ("amount")`);
    await queryRunner.query(`CREATE FUNCTION wallet_transaction_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'wallet_transaction is append-only';
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "wallet_transaction_append_only" BEFORE UPDATE OR DELETE ON "wallet_transaction"
    FOR EACH ROW EXECUTE FUNCTION wallet_transaction_append_only()`);
    await queryRunner.query(`CREATE TABLE "wallet" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "name" text, "currency" text NOT NULL, "isDefault" boolean NOT NULL, "archivedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "UQ_wallet_currency" UNIQUE ("businessId", "id", "currency"), CONSTRAINT "CHK_wallet_default" CHECK (NOT "isDefault" OR ("currency" = 'DZD' AND "archivedAt" IS NULL)), CONSTRAINT "CHK_wallet_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "PK_bec464dd8d54c39c54fd32e2334" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_bae94f2d946083cf23e6b9278a" ON "wallet" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "wallet_default" ON "wallet" ("businessId") WHERE "isDefault"`);
    await queryRunner.query(`CREATE TABLE "finance_key" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "key" text NOT NULL, "bodyHash" text, "resultId" bigint, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_9e646d7a0d855ac00f8e65bb898" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_0bd312bf6b766715d2e3382ac3" ON "finance_key" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_key_once" ON "finance_key" ("businessId", "key")`);
    await queryRunner.query(`ALTER TABLE "wallet_transaction"
    ADD CONSTRAINT "FK_wallet_transaction_wallet" FOREIGN KEY ("businessId", "walletId", "currency")
    REFERENCES "wallet" ("businessId", "id", "currency")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'FinanceWallets1799200000000',
      lost: 'the wallets of businesses and the money booked in them',
      when: ['"wallet_transaction"', '"wallet" WHERE NOT "isDefault" OR "name" IS NOT NULL'],
    });
    await queryRunner.query(`DROP TABLE "finance_key"`);
    await queryRunner.query(`DROP TABLE "wallet_transaction"`);
    await queryRunner.query(`DROP TABLE "wallet"`);
    await queryRunner.query(`DROP FUNCTION wallet_transaction_append_only()`);
  }
}
