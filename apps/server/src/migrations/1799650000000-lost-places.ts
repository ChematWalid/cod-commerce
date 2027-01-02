import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const LOSSES_NOT_WHOLLY_AT_THE_REST = `"goods_lost_place" place WHERE NOT EXISTS (
        SELECT 1 FROM "goods_out" goods
        JOIN "inventory_location" location ON location."businessId" = goods."businessId"
          AND location."storeId" = goods."storeId" AND location."holdsRest"
        WHERE goods."businessId" = place."businessId" AND goods."storeId" = place."storeId"
          AND goods."codOrderId" = place."codOrderId" AND goods."variantId" = place."variantId"
          AND location."id" = place."locationId" AND goods."journalledLostFromShelf" = place."units")`;

export class LostPlaces1799650000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "goods_lost_place" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "variantId" integer NOT NULL, "locationId" bigint NOT NULL, "units" integer NOT NULL, CONSTRAINT "CHK_goods_lost_place_units" CHECK ("units" > 0), CONSTRAINT "CHK_goods_lost_place_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_7c41b12d84a542f0600c427c4cb" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_739d79ea0e89244764282ca159" ON "goods_lost_place" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "goods_lost_place_location" ON "goods_lost_place" ("businessId", "storeId", "locationId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "goods_lost_place_scope" ON "goods_lost_place" ("businessId", "storeId", "codOrderId", "variantId", "locationId")`);
    await queryRunner.query(`ALTER TABLE "goods_lost_place" ADD CONSTRAINT "FK_9011d51576b300314db6c64b148" FOREIGN KEY ("businessId", "storeId", "codOrderId", "variantId") REFERENCES "goods_out"("businessId","storeId","codOrderId","variantId") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_lost_place" ADD CONSTRAINT "FK_b2f774e29dabe24f7daf41ab582" FOREIGN KEY ("businessId", "storeId", "locationId") REFERENCES "inventory_location"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'LostPlaces1799650000000',
      lost: 'the locations lost units are missing from',
      when: [LOSSES_NOT_WHOLLY_AT_THE_REST],
    });
    await queryRunner.query(`DROP TABLE "goods_lost_place"`);
  }
}
