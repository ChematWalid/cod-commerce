import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class FinanceCosts1800300000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "expense" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "productId" integer, "schedule" text NOT NULL, "category" text NOT NULL, "name" text NOT NULL, "walletId" bigint, "startsOn" date NOT NULL, "nextDueOn" date, "endsOn" date, "createdById" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_expense_category" CHECK ("category" NOT IN ('salaries', 'commissions')), CONSTRAINT "CHK_expense_product" CHECK ("productId" IS NULL OR "storeId" IS NOT NULL), CONSTRAINT "CHK_expense_per_order" CHECK ("schedule" <> 'per-order' OR ("walletId" IS NULL AND "nextDueOn" IS NULL)), CONSTRAINT "CHK_expense_ends" CHECK ("endsOn" >= "startsOn" - 1), CONSTRAINT "PK_edd925b450e13ea36197c9590fc" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_d0dd7c58abc891d8ecc66686c7" ON "expense" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "expense_scope" ON "expense" ("businessId", "id")`);
    await queryRunner.query(`CREATE INDEX "expense_list" ON "expense" ("businessId", "startsOn", "id")`);
    await queryRunner.query(`CREATE INDEX "expense_due" ON "expense" ("nextDueOn") WHERE "nextDueOn" IS NOT NULL`);
    await queryRunner.query(`CREATE TABLE "expense_amount" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "expenseId" bigint NOT NULL, "validFrom" date NOT NULL, "amount" bigint NOT NULL, "createdById" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_expense_amount_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "CHK_expense_amount_amount" CHECK ("amount" > 0), CONSTRAINT "PK_c06f57c03621311c4048f59a44d" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_d608570e3fd8bf073b72f3e3ad" ON "expense_amount" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "expense_amount_of" ON "expense_amount" ("businessId", "expenseId", "validFrom", "id")`);
    await queryRunner.query(`CREATE TABLE "expense_change" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "expenseId" bigint NOT NULL, "kind" text NOT NULL, "fromDay" date NOT NULL, "createdById" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_expense_change_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "CHK_expense_change_kind" CHECK ("kind" IN ('ended-in-past', 'category')), CONSTRAINT "PK_28b7253669bc564ca43ab50cfe2" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_4d3c262981da5c452af9ef9e07" ON "expense_change" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "expense_change_of" ON "expense_change" ("businessId", "expenseId")`);
    await queryRunner.query(`CREATE TABLE "expense_entry" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "expenseId" bigint, "salaryPaymentId" bigint, "administratorId" integer, "memberId" bigint, "dueOn" date NOT NULL, "amount" bigint NOT NULL, "aboutEntryId" bigint, "walletId" bigint, "note" text, "actorId" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_expense_entry_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "CHK_expense_entry_amount" CHECK ("amount" <> 0 AND ("amount" > 0 OR "aboutEntryId" IS NOT NULL)), CONSTRAINT "CHK_expense_entry_source" CHECK (("expenseId" IS NULL) <> ("salaryPaymentId" IS NULL)), CONSTRAINT "CHK_expense_entry_person" CHECK (("salaryPaymentId" IS NULL) = ("memberId" IS NULL) AND ("salaryPaymentId" IS NULL) = ("administratorId" IS NULL)), CONSTRAINT "CHK_expense_entry_correction" CHECK ("aboutEntryId" IS NULL OR "note" IS NOT NULL), CONSTRAINT "PK_11a16ccf2ec66223b0241fd6cae" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_fe69cc3c10493c72b05ab47c95" ON "expense_entry" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "expense_entry_scope" ON "expense_entry" ("businessId", "id", "dueOn")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "expense_entry_due_once" ON "expense_entry" ("businessId", "expenseId", "dueOn") WHERE "aboutEntryId" IS NULL`);
    await queryRunner.query(`CREATE UNIQUE INDEX "expense_entry_salary_once" ON "expense_entry" ("businessId", "salaryPaymentId") WHERE "aboutEntryId" IS NULL`);
    await queryRunner.query(`CREATE INDEX "expense_entry_about" ON "expense_entry" ("businessId", "aboutEntryId") WHERE "aboutEntryId" IS NOT NULL`);
    await queryRunner.query(`CREATE INDEX "expense_entry_day" ON "expense_entry" ("businessId", "dueOn", "id")`);
    await queryRunner.query(`CREATE TABLE "ad_spend" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "platform" text NOT NULL, "currency" text NOT NULL, "amount" bigint NOT NULL, "spentOn" date NOT NULL, "productId" integer, "adId" text, "walletId" bigint, "aboutId" bigint, "source" text NOT NULL, "note" text, "actorId" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_ad_spend_amount" CHECK ("amount" <> 0 AND ("amount" > 0 OR "aboutId" IS NOT NULL)), CONSTRAINT "CHK_ad_spend_ad" CHECK ("adId" IS NULL OR "productId" IS NOT NULL), CONSTRAINT "CHK_ad_spend_product" CHECK ("productId" IS NULL OR "storeId" IS NOT NULL), CONSTRAINT "CHK_ad_spend_source" CHECK ("source" IN ('manual')), CONSTRAINT "CHK_ad_spend_correction" CHECK ("aboutId" IS NULL OR "note" IS NOT NULL), CONSTRAINT "PK_7166800438768e6edc30571af2a" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_2b8796ac8b43a609331ab24426" ON "ad_spend" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "ad_spend_scope" ON "ad_spend" ("businessId", "id", "spentOn", "currency")`);
    await queryRunner.query(`CREATE INDEX "ad_spend_about" ON "ad_spend" ("businessId", "aboutId") WHERE "aboutId" IS NOT NULL`);
    await queryRunner.query(`CREATE INDEX "ad_spend_day" ON "ad_spend" ("businessId", "spentOn", "id")`);
    await queryRunner.query(`CREATE TABLE "exchange_rate" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "currency" text NOT NULL, "validFrom" date NOT NULL, "dzdPer100" integer NOT NULL, "actorId" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_exchange_rate_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "CHK_exchange_rate_currency" CHECK ("currency" <> 'DZD'), CONSTRAINT "CHK_exchange_rate_rate" CHECK ("dzdPer100" > 0), CONSTRAINT "PK_5c5d27d2b900ef6cdeef0398472" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_59b501f68d0a7a82d6d15aaf1e" ON "exchange_rate" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "exchange_rate_of" ON "exchange_rate" ("businessId", "currency", "validFrom", "id")`);
    await queryRunner.query(`CREATE INDEX "exchange_rate_day" ON "exchange_rate" ("businessId", "validFrom", "id")`);
    await queryRunner.query(`ALTER TABLE "expense_amount" ADD CONSTRAINT "FK_9f6e5faa2255838427705ec31d7" FOREIGN KEY ("businessId", "expenseId") REFERENCES "expense"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "expense_change" ADD CONSTRAINT "FK_3f5cd8ae294c36dc2ee37a4ffc6" FOREIGN KEY ("businessId", "expenseId") REFERENCES "expense"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "expense_entry" ADD CONSTRAINT "FK_8bbb7e95372b1de6993e42c0481" FOREIGN KEY ("businessId", "expenseId") REFERENCES "expense"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "expense_entry" ADD CONSTRAINT "FK_87d85592e240559f7ea9afc1ab3" FOREIGN KEY ("businessId", "aboutEntryId", "dueOn") REFERENCES "expense_entry"("businessId","id","dueOn") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "ad_spend" ADD CONSTRAINT "FK_7e3115f7ab6198c2feeedb564e8" FOREIGN KEY ("businessId", "aboutId", "spentOn", "currency") REFERENCES "ad_spend"("businessId","id","spentOn","currency") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "finance_settings" ADD "hasNoFixedCosts" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`CREATE FUNCTION expense_amount_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'expense_amount is append-only';
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "expense_amount_append_only" BEFORE UPDATE OR DELETE ON "expense_amount"
    FOR EACH ROW EXECUTE FUNCTION expense_amount_append_only()`);
    await queryRunner.query(`CREATE FUNCTION expense_change_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'expense_change is append-only';
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "expense_change_append_only" BEFORE UPDATE OR DELETE ON "expense_change"
    FOR EACH ROW EXECUTE FUNCTION expense_change_append_only()`);
    await queryRunner.query(`CREATE FUNCTION expense_entry_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'expense_entry is append-only';
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "expense_entry_append_only" BEFORE UPDATE OR DELETE ON "expense_entry"
    FOR EACH ROW EXECUTE FUNCTION expense_entry_append_only()`);
    await queryRunner.query(`CREATE FUNCTION ad_spend_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'ad_spend is append-only';
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "ad_spend_append_only" BEFORE UPDATE OR DELETE ON "ad_spend"
    FOR EACH ROW EXECUTE FUNCTION ad_spend_append_only()`);
    await queryRunner.query(`CREATE FUNCTION exchange_rate_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'exchange_rate is append-only';
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "exchange_rate_append_only" BEFORE UPDATE OR DELETE ON "exchange_rate"
    FOR EACH ROW EXECUTE FUNCTION exchange_rate_append_only()`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'FinanceCosts1800300000000',
      lost: 'recorded costs, ad spend, exchange rates and which businesses said they have no fixed costs',
      when: [
        '"expense"',
        '"expense_entry"',
        '"ad_spend"',
        '"exchange_rate"',
        '"finance_settings" WHERE "hasNoFixedCosts"',
      ],
    });
    await queryRunner.query(`DROP TABLE "exchange_rate"`);
    await queryRunner.query(`DROP FUNCTION exchange_rate_append_only()`);
    await queryRunner.query(`DROP TABLE "ad_spend"`);
    await queryRunner.query(`DROP FUNCTION ad_spend_append_only()`);
    await queryRunner.query(`DROP TABLE "expense_entry"`);
    await queryRunner.query(`DROP FUNCTION expense_entry_append_only()`);
    await queryRunner.query(`DROP TABLE "expense_change"`);
    await queryRunner.query(`DROP FUNCTION expense_change_append_only()`);
    await queryRunner.query(`DROP TABLE "expense_amount"`);
    await queryRunner.query(`DROP FUNCTION expense_amount_append_only()`);
    await queryRunner.query(`DROP TABLE "expense"`);
    await queryRunner.query(`ALTER TABLE "finance_settings" DROP COLUMN "hasNoFixedCosts"`);
  }
}
