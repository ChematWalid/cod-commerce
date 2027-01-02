import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const COUNTED_OR_MENDED_AT_ONE_LOCATION = `"shelf_count" counted
        JOIN "inventory_location" location ON location."businessId" = counted."businessId"
          AND location."storeId" = counted."storeId" AND location."id" = counted."locationId"
        WHERE counted."lastCount" > 0 OR (counted."mendedSinceCount" > 0 AND NOT location."holdsRest")`;

const LOSSES_THAT_WOULD_COME_BACK_WITH_ANOTHER_COUNT = `"goods_lost_place" place
        WHERE place."shelfCounts" IS DISTINCT FROM (
          SELECT item."shelfCounts" FROM "inventory_item" item
          WHERE item."businessId" = place."businessId" AND item."storeId" = place."storeId"
            AND item."variantId" = place."variantId")
        OR place."shelfCounts" <> COALESCE((
          SELECT max(move."shelfCounts") FROM "goods_move" move
          WHERE move."businessId" = place."businessId" AND move."storeId" = place."storeId"
            AND move."codOrderId" = place."codOrderId" AND move."variantId" = place."variantId"
            AND move."units" < 0 AND move."isCounted"), 0)`;

const EARLIER_COUNTS_WERE_OF_EVERY_LOCATION_SQL = `
  UPDATE "inventory_item" SET "lastWholeCount" = "shelfCounts" WHERE "shelfCounts" > 0`;

const MENDED_UNITS_ARE_AT_THE_REST_SQL = `
  INSERT INTO "shelf_count" ("businessId", "storeId", "id", "variantId", "locationId", "mendedSinceCount")
  SELECT item."businessId", item."storeId", item."id", item."variantId", location."id", item."mendedSinceCount"
  FROM "inventory_item" item
  JOIN "inventory_location" location ON location."businessId" = item."businessId" AND location."storeId" = item."storeId"
    AND location."holdsRest"
  WHERE item."mendedSinceCount" > 0`;

const LOST_PLACES_KNOW_THE_COUNTS_SO_FAR_SQL = `
  UPDATE "goods_lost_place" place SET "shelfCounts" = item."shelfCounts"
  FROM "inventory_item" item
  WHERE item."businessId" = place."businessId" AND item."storeId" = place."storeId" AND item."variantId" = place."variantId"`;

const LOSSES_WITHOUT_A_PLACE_WERE_AT_THE_REST_SQL = `
  INSERT INTO "goods_lost_place"
    ("businessId", "storeId", "id", "codOrderId", "variantId", "locationId", "units", "shelfCounts")
  SELECT goods."businessId", goods."storeId", goods."id", goods."codOrderId", goods."variantId", location."id",
    goods."journalledLostFromShelf",
    COALESCE((
      SELECT max(move."shelfCounts") FROM "goods_move" move
      WHERE move."businessId" = goods."businessId" AND move."storeId" = goods."storeId"
        AND move."codOrderId" = goods."codOrderId" AND move."variantId" = goods."variantId"
        AND move."units" < 0 AND move."isCounted"
    ), 0)
  FROM "goods_out" goods
  JOIN "inventory_location" location ON location."businessId" = goods."businessId" AND location."storeId" = goods."storeId"
    AND location."holdsRest"
  WHERE goods."journalledLostFromShelf" > 0 AND NOT EXISTS (
    SELECT 1 FROM "goods_lost_place" place
    WHERE place."businessId" = goods."businessId" AND place."storeId" = goods."storeId"
      AND place."codOrderId" = goods."codOrderId" AND place."variantId" = goods."variantId")`;

const MENDED_UNITS_OF_THE_ITEM_SQL = `
  UPDATE "inventory_item" item SET "mendedSinceCount" = mended."units"
  FROM (
    SELECT "businessId", "storeId", "variantId", sum("mendedSinceCount") AS "units" FROM "shelf_count"
    GROUP BY "businessId", "storeId", "variantId"
  ) mended
  WHERE item."businessId" = mended."businessId" AND item."storeId" = mended."storeId" AND item."variantId" = mended."variantId"`;

export class CountsPerLocation1799660000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.createShelfCounts(queryRunner);
    await queryRunner.query(`ALTER TABLE "inventory_item" ADD "lastWholeCount" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(EARLIER_COUNTS_WERE_OF_EVERY_LOCATION_SQL);
    await queryRunner.query(MENDED_UNITS_ARE_AT_THE_REST_SQL);
    await queryRunner.query(`ALTER TABLE "inventory_item" DROP COLUMN "mendedSinceCount"`);
    await queryRunner.query(`ALTER TABLE "goods_lost_place" ADD "shelfCounts" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(LOST_PLACES_KNOW_THE_COUNTS_SO_FAR_SQL);
    await queryRunner.query(LOSSES_WITHOUT_A_PLACE_WERE_AT_THE_REST_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'CountsPerLocation1799660000000',
      lost: 'the counts and mended units of single locations, and the counts that came before a loss',
      when: [COUNTED_OR_MENDED_AT_ONE_LOCATION, LOSSES_THAT_WOULD_COME_BACK_WITH_ANOTHER_COUNT],
    });
    await queryRunner.query(`ALTER TABLE "goods_lost_place" DROP COLUMN "shelfCounts"`);
    await queryRunner.query(`ALTER TABLE "inventory_item" ADD "mendedSinceCount" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(MENDED_UNITS_OF_THE_ITEM_SQL);
    await queryRunner.query(`ALTER TABLE "inventory_item" DROP COLUMN "lastWholeCount"`);
    await queryRunner.query(`DROP TABLE "shelf_count"`);
  }

  private async createShelfCounts(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "shelf_count" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "variantId" integer NOT NULL, "locationId" bigint NOT NULL, "lastCount" integer NOT NULL DEFAULT 0, "mendedSinceCount" integer NOT NULL DEFAULT 0, CONSTRAINT "CHK_shelf_count_figures" CHECK ("lastCount" >= 0 AND "mendedSinceCount" >= 0), CONSTRAINT "CHK_shelf_count_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_c61d4f7c7e6141e1e591b199fc4" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_70e6b5f6742db65abaa039cbed" ON "shelf_count" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "shelf_count_scope" ON "shelf_count" ("businessId", "storeId", "variantId", "locationId")`);
    await queryRunner.query(`ALTER TABLE "shelf_count" ADD CONSTRAINT "FK_1165100f7010357e7cfb3daed43" FOREIGN KEY ("businessId", "storeId", "variantId") REFERENCES "inventory_item"("businessId","storeId","variantId") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "shelf_count" ADD CONSTRAINT "FK_9d2eb1332d91c815d7d88602a00" FOREIGN KEY ("businessId", "storeId", "locationId") REFERENCES "inventory_location"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }
}
