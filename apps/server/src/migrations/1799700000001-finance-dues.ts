import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FinanceDues1799700000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "finance_due" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "kind" text NOT NULL, "codOrderId" bigint NOT NULL, "parcelId" bigint, "endId" bigint, "returnId" bigint, "carrierAccountId" bigint, "dueAt" TIMESTAMP WITH TIME ZONE NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_finance_due_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "CHK_finance_due_kind" CHECK ("kind" IN ('buyer-refund', 'carrier-compensation')), CONSTRAINT "CHK_finance_due_end" CHECK (("kind" = 'carrier-compensation') = ("endId" IS NOT NULL)), CONSTRAINT "CHK_finance_due_return" CHECK ("returnId" IS NULL OR "kind" = 'buyer-refund'), CONSTRAINT "PK_79455d032ad00300f260e41289f" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_42bd52c5e9483bceb77afb8949" ON "finance_due" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_due_scope" ON "finance_due" ("businessId", "id")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_due_of_return" ON "finance_due" ("businessId", "returnId") WHERE "returnId" IS NOT NULL`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_due_of_end" ON "finance_due" ("businessId", "endId") WHERE "endId" IS NOT NULL`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_due_of_exchange" ON "finance_due" ("businessId", "codOrderId") WHERE "kind" = 'buyer-refund' AND "returnId" IS NULL`);
    await queryRunner.query(`CREATE INDEX "finance_due_list" ON "finance_due" ("businessId", "kind", "dueAt", "id")`);
    await queryRunner.query(`CREATE TABLE "finance_due_entry" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "dueId" bigint NOT NULL, "sequence" integer NOT NULL, "kind" text NOT NULL, "amount" bigint, "walletId" bigint, "method" text, "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL, "correctsId" bigint, "note" text, "actorId" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_finance_due_entry_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "CHK_finance_due_entry_kind" CHECK ("kind" IN ('proposal', 'amount', 'payment', 'correction', 'reversed', 'given-back', 'kept')), CONSTRAINT "CHK_finance_due_entry_amount" CHECK (("kind" <> 'proposal' OR "amount" IS NOT NULL) AND ("kind" NOT IN ('proposal', 'amount') OR COALESCE("amount", 0) >= 0)), CONSTRAINT "CHK_finance_due_entry_payment" CHECK ("kind" <> 'payment' OR (COALESCE("amount", 0) > 0 AND "walletId" IS NOT NULL AND "method" IS NOT NULL)), CONSTRAINT "CHK_finance_due_entry_given_back" CHECK ("kind" <> 'given-back' OR COALESCE("amount", 0) > 0), CONSTRAINT "CHK_finance_due_entry_kept" CHECK ("kind" <> 'kept' OR (COALESCE("amount", 0) > 0 AND "note" IS NOT NULL)), CONSTRAINT "CHK_finance_due_entry_correction" CHECK ("kind" <> 'correction' OR (COALESCE("amount", 0) > 0 AND "note" IS NOT NULL)), CONSTRAINT "CHK_finance_due_entry_corrects" CHECK (("kind" = 'correction') = ("correctsId" IS NOT NULL)), CONSTRAINT "CHK_finance_due_entry_reversed" CHECK ("kind" <> 'reversed' OR "amount" IS NULL), CONSTRAINT "PK_1a3faaf95c98b86fef63cca9187" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_946ce19d2cc9ff747a62f6ca0d" ON "finance_due_entry" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_due_entry_scope" ON "finance_due_entry" ("businessId", "id")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_due_entry_of" ON "finance_due_entry" ("businessId", "dueId", "id")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_due_entry_sequence" ON "finance_due_entry" ("businessId", "dueId", "sequence")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "finance_due_entry_reversed_once" ON "finance_due_entry" ("businessId", "dueId") WHERE "kind" = 'reversed'`);
    await queryRunner.query(`ALTER TABLE "finance_due_entry" ADD CONSTRAINT "FK_e76cb279588aa50cccc414b960d" FOREIGN KEY ("businessId", "dueId") REFERENCES "finance_due"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "finance_due_entry" ADD CONSTRAINT "FK_fb4994821ff03bfb8594b4e89ac" FOREIGN KEY ("businessId", "dueId", "correctsId") REFERENCES "finance_due_entry"("businessId","dueId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" ADD CONSTRAINT "FK_f1a422d44b81e004d7f4b3b9163" FOREIGN KEY ("businessId", "dueEntryId") REFERENCES "finance_due_entry"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`CREATE FUNCTION finance_due_entry_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'finance_due_entry is append-only';
  END;
  $$`);
    await queryRunner.query(`CREATE TRIGGER "finance_due_entry_append_only" BEFORE UPDATE OR DELETE ON "finance_due_entry"
    FOR EACH ROW EXECUTE FUNCTION finance_due_entry_append_only()`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "finance_due") THEN
        RAISE EXCEPTION 'Cannot revert FinanceDues1799700000001: what is owed to buyers and was paid to them would be lost';
      END IF;
    END $$`);
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" DROP CONSTRAINT "FK_f1a422d44b81e004d7f4b3b9163"`);
    await queryRunner.query(`DROP TABLE "finance_due_entry"`);
    await queryRunner.query(`DROP FUNCTION finance_due_entry_append_only()`);
    await queryRunner.query(`DROP TABLE "finance_due"`);
  }
}
