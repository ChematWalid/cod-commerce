import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class ReturnPlaces1799640000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE UNIQUE INDEX "goods_back_scope" ON "goods_back" ("businessId", "storeId", "returnId", "variantId")`);
    await queryRunner.query(`CREATE TABLE "goods_back_place" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "returnId" bigint NOT NULL, "variantId" integer NOT NULL, "locationId" bigint NOT NULL, "shelfMoved" integer NOT NULL, CONSTRAINT "CHK_goods_back_place_units" CHECK ("shelfMoved" <> 0), CONSTRAINT "CHK_goods_back_place_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_c49a48d7de207528d976c6435c6" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_9ef104c8650e5a714fb6ec7ef3" ON "goods_back_place" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "goods_back_place_location" ON "goods_back_place" ("businessId", "storeId", "locationId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "goods_back_place_scope" ON "goods_back_place" ("businessId", "storeId", "returnId", "variantId", "locationId")`);
    await queryRunner.query(`ALTER TABLE "goods_back_place" ADD CONSTRAINT "FK_220d56ede709099e3bbad7bd210" FOREIGN KEY ("businessId", "storeId", "returnId", "variantId") REFERENCES "goods_back"("businessId","storeId","returnId","variantId") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "goods_back_place" ADD CONSTRAINT "FK_791454167ca6ecc7008c72c7948" FOREIGN KEY ("businessId", "storeId", "locationId") REFERENCES "inventory_location"("businessId","storeId","id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'ReturnPlaces1799640000000',
      lost: 'the locations returned units went to',
      when: ['"goods_back_place"'],
    });
    await queryRunner.query(`DROP TABLE "goods_back_place"`);
    await queryRunner.query(`DROP INDEX "goods_back_scope"`);
  }
}
