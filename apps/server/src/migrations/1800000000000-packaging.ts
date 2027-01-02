import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class Packaging1800000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "packaging" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "name" text NOT NULL, "unitPrice" integer, "lowQuantity" integer, "availableQty" integer NOT NULL DEFAULT 0, "damagedQty" integer NOT NULL DEFAULT 0, "archivedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_packaging_low" CHECK ("lowQuantity" >= 0), CONSTRAINT "CHK_packaging_price" CHECK ("unitPrice" >= 0), CONSTRAINT "CHK_packaging_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_c555edac95babf9a092ff829eba" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_2d3a07afc4ed492c73708f71c1" ON "packaging" ("businessId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "packaging_scope" ON "packaging" ("businessId", "storeId", "id")`);
    await queryRunner.query(`CREATE TABLE "packaging_product" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "packagingId" bigint NOT NULL, "productId" integer NOT NULL, CONSTRAINT "CHK_packaging_product_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_90aff27502ea229b0ca4d5cb303" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_f788e1e922133c89388b22c868" ON "packaging_product" ("businessId")`);
    await queryRunner.query(`CREATE INDEX "packaging_product_product" ON "packaging_product" ("businessId", "storeId", "productId")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "packaging_product_scope" ON "packaging_product" ("businessId", "storeId", "packagingId", "productId")`);
    await queryRunner.query(`ALTER TABLE "packaging_product" ADD CONSTRAINT "FK_2af29c8152373a0acd8f7980bea" FOREIGN KEY ("businessId", "storeId", "packagingId") REFERENCES "packaging"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "packaging_product" ADD CONSTRAINT "FK_ae77830a19d379d16d4ecd0864d" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "inventory_movement" ADD "packagingId" bigint, ALTER COLUMN "variantId" DROP NOT NULL, ALTER COLUMN "productId" DROP NOT NULL, ALTER COLUMN "itemSku" DROP NOT NULL, ADD CONSTRAINT "CHK_inventory_movement_item" CHECK (num_nonnulls("variantId", "productId", "itemSku") = CASE WHEN "packagingId" IS NULL THEN 3 ELSE 0 END)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'Packaging1800000000000',
      lost: 'the packaging of stores and its stock history',
      when: ['"packaging"', '"inventory_movement" WHERE "packagingId" IS NOT NULL'],
    });
    await queryRunner.query(`ALTER TABLE "inventory_movement" DROP CONSTRAINT "CHK_inventory_movement_item", DROP COLUMN "packagingId", ALTER COLUMN "variantId" SET NOT NULL, ALTER COLUMN "productId" SET NOT NULL, ALTER COLUMN "itemSku" SET NOT NULL`);
    await queryRunner.query(`DROP TABLE "packaging_product"`);
    await queryRunner.query(`DROP TABLE "packaging"`);
  }
}
