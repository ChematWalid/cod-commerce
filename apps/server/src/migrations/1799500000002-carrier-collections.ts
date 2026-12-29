import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CarrierCollections1799500000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "carrier_collection" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "carrierAccountId" bigint NOT NULL, "walletId" bigint, "coveredAmount" bigint NOT NULL, "charges" bigint NOT NULL, "expectedAmount" bigint NOT NULL, "receivedAmount" bigint NOT NULL, "difference" bigint NOT NULL, "orderCount" integer NOT NULL, "startDate" TIMESTAMP WITH TIME ZONE, "endDate" TIMESTAMP WITH TIME ZONE, "isOpeningBalance" boolean NOT NULL, "note" text, "actorId" integer, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "undoneAt" TIMESTAMP WITH TIME ZONE, "undoneById" integer, "undoNote" text, CONSTRAINT "CHK_carrier_collection_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "CHK_carrier_collection_expected" CHECK ("expectedAmount" = "coveredAmount" - "charges"), CONSTRAINT "CHK_carrier_collection_difference" CHECK ("difference" = "receivedAmount" - "expectedAmount"), CONSTRAINT "CHK_carrier_collection_charges" CHECK ("isOpeningBalance" OR "charges" <= "coveredAmount"), CONSTRAINT "CHK_carrier_collection_received" CHECK ("isOpeningBalance" OR "receivedAmount" >= 0), CONSTRAINT "CHK_carrier_collection_covered" CHECK ("coveredAmount" >= 0 AND "orderCount" >= 0), CONSTRAINT "CHK_carrier_collection_opening" CHECK (NOT "isOpeningBalance" OR ("walletId" IS NULL AND "difference" = 0)), CONSTRAINT "CHK_carrier_collection_undone" CHECK (("undoneAt" IS NULL) = ("undoNote" IS NULL)), CONSTRAINT "PK_b500301c3d49de7e833759b58b3" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_67717514aaaba0b1b6d5b57254" ON "carrier_collection" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_collection_scope" ON "carrier_collection" ("businessId", "id")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_collection_opening_once" ON "carrier_collection" ("businessId", "carrierAccountId") WHERE "isOpeningBalance" AND "undoneAt" IS NULL`);
    await queryRunner.query(`CREATE TABLE "carrier_collection_difference" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "collectionId" bigint NOT NULL, "category" text NOT NULL, "amount" bigint NOT NULL, CONSTRAINT "CHK_carrier_collection_difference_amount" CHECK ("amount" <> 0), CONSTRAINT "PK_c6b4e5391006aa68c9664b290a3" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_342aa14813156ca5a24c812f64" ON "carrier_collection_difference" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_collection_difference_once" ON "carrier_collection_difference" ("businessId", "collectionId", "category")`);
    await queryRunner.query(`CREATE TABLE "carrier_collection_order" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "collectionId" bigint NOT NULL, "codOrderId" bigint NOT NULL, "endId" bigint NOT NULL, "amount" bigint NOT NULL, "isUnpaid" boolean NOT NULL, "undoneAt" TIMESTAMP WITH TIME ZONE, "releasedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_carrier_collection_order_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "CHK_carrier_collection_order_amount" CHECK ("amount" > 0), CONSTRAINT "PK_c40d7d85b1f42ca8c695fab18c0" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_967183ad572ab3ee1b1418b334" ON "carrier_collection_order" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_collection_order_scope" ON "carrier_collection_order" ("businessId", "id")`);
    await queryRunner.query(`CREATE INDEX "carrier_collection_order_of" ON "carrier_collection_order" ("businessId", "collectionId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "carrier_collection_order_standing" ON "carrier_collection_order" ("businessId", "codOrderId") WHERE "undoneAt" IS NULL AND "releasedAt" IS NULL`);
    await queryRunner.query(`ALTER TABLE "carrier_collection_difference" ADD CONSTRAINT "FK_7cb78a71467d76862980ab8bbf2" FOREIGN KEY ("businessId", "collectionId") REFERENCES "carrier_collection"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "carrier_collection_order" ADD CONSTRAINT "FK_6255f93d9455bc284ea3c6608f9" FOREIGN KEY ("businessId", "collectionId") REFERENCES "carrier_collection"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" ADD CONSTRAINT "FK_375a6c8eb8d202530add2365c5c" FOREIGN KEY ("businessId", "collectionId") REFERENCES "carrier_collection"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" ADD CONSTRAINT "FK_fc434dca4a3ac31f471751f9b3a" FOREIGN KEY ("businessId", "coverageId") REFERENCES "carrier_collection_order"("businessId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(
      `CREATE INDEX "carrier_charge_entry_collection" ON "carrier_charge_entry" ("businessId", "collectionId") WHERE "collectionId" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "carrier_collection") THEN
        RAISE EXCEPTION 'Cannot revert CarrierCollections1799500000002: orders would stay paid without the payouts that cover them';
      END IF;
    END $$`);
    await queryRunner.query(`DROP INDEX "carrier_charge_entry_collection"`);
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" DROP CONSTRAINT "FK_fc434dca4a3ac31f471751f9b3a"`);
    await queryRunner.query(`ALTER TABLE "carrier_charge_entry" DROP CONSTRAINT "FK_375a6c8eb8d202530add2365c5c"`);
    await queryRunner.query(`DROP TABLE "carrier_collection_order"`);
    await queryRunner.query(`DROP TABLE "carrier_collection_difference"`);
    await queryRunner.query(`DROP TABLE "carrier_collection"`);
  }
}
