import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const MOVED = 'CHK_goods_back_moved';
const MISSING_SINCE = 'CHK_goods_back_missing_since';

export class MissingSettlements1799800000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "missing_settlement" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "returnId" bigint NOT NULL, "variantId" integer NOT NULL, "from" text NOT NULL, "outcome" text NOT NULL, "quantity" integer NOT NULL, "isCounted" boolean NOT NULL, "journalledLost" integer NOT NULL, "locationId" bigint, "shelfCounts" integer NOT NULL DEFAULT 0, "damagedCounts" integer NOT NULL DEFAULT 0, "note" text, "actorId" integer, "settledAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_missing_settlement_loss" CHECK (CASE WHEN "outcome" = 'written-off' THEN "journalledLost" = CASE WHEN "isCounted" THEN "quantity" ELSE 0 END WHEN "from" = 'written-off' THEN "journalledLost" BETWEEN -"quantity" AND 0 ELSE "journalledLost" = 0 END), CONSTRAINT "CHK_missing_settlement_place" CHECK (("locationId" IS NOT NULL) = ("isCounted" AND "outcome" = 'restock')), CONSTRAINT "CHK_missing_settlement_quantity" CHECK ("quantity" > 0), CONSTRAINT "CHK_missing_settlement_moves_on" CHECK ("from" <> "outcome"), CONSTRAINT "CHK_missing_settlement_outcome" CHECK ("outcome" IN ('restock', 'damaged', 'written-off')), CONSTRAINT "CHK_missing_settlement_from" CHECK ("from" IN ('missing', 'written-off')), CONSTRAINT "CHK_missing_settlement_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_c8956e82af8dbd8f212885c69e0" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_20430ce614b61f1191e32b3f8f" ON "missing_settlement" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "missing_settlement_location" ON "missing_settlement" ("businessId", "storeId", "locationId")`);
    await queryRunner.query(`CREATE INDEX "missing_settlement_goods" ON "missing_settlement" ("businessId", "storeId", "returnId", "variantId")`);
    await queryRunner.query(`ALTER TABLE "missing_settlement" ADD CONSTRAINT "FK_fa8d5f00acb787542236d4c871b" FOREIGN KEY ("businessId", "storeId", "returnId", "variantId") REFERENCES "goods_back"("businessId","storeId","returnId","variantId") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "missing_settlement" ADD CONSTRAINT "FK_b50d8bbdff21175fe1b4281ad75" FOREIGN KEY ("businessId", "storeId", "locationId") REFERENCES "inventory_location"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_back" DROP CONSTRAINT "${MOVED}", ADD CONSTRAINT "${MOVED}" CHECK ("shelfMoved" BETWEEN -("restockedQty" + "damagedQty" + "missingQty" + "writtenOffQty") AND "restockedQty" AND "damagedMoved" BETWEEN 0 AND "damagedQty") NOT VALID, DROP CONSTRAINT "${MISSING_SINCE}", ADD CONSTRAINT "${MISSING_SINCE}" CHECK (("missingQty" = 0 AND "writtenOffQty" = 0) OR "missingSince" IS NOT NULL) NOT VALID`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'MissingSettlements1799800000000',
      lost: 'how missing units were settled',
      when: ['"missing_settlement"'],
    });
    await queryRunner.query(`ALTER TABLE "goods_back" DROP CONSTRAINT "${MISSING_SINCE}", ADD CONSTRAINT "${MISSING_SINCE}" CHECK ("missingQty" = 0 OR "missingSince" IS NOT NULL), DROP CONSTRAINT "${MOVED}", ADD CONSTRAINT "${MOVED}" CHECK ("shelfMoved" BETWEEN -("damagedQty" + "missingQty" + "writtenOffQty") AND "restockedQty" AND "damagedMoved" BETWEEN 0 AND "damagedQty") NOT VALID`);
    await queryRunner.query(`DROP TABLE "missing_settlement"`);
  }
}
