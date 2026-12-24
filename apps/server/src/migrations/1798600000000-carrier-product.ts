import type { MigrationInterface, QueryRunner } from 'typeorm';

/** P5.S6: `carrier_product`, the product a carrier account holds for one of our variants. A new, empty table. */
export class CarrierProduct1798600000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "carrier_product" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "carrierAccountId" bigint NOT NULL, "variantId" bigint NOT NULL, "carrierProductId" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_carrier_product_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_c53320daaa2fa03153cd464c193" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_53bd8d336116fc58f5b366a7b4" ON "carrier_product" ("businessId") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "carrier_product_variant" ON "carrier_product" ("businessId", "carrierAccountId", "variantId") `);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."carrier_product_variant"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_53bd8d336116fc58f5b366a7b4"`);
        await queryRunner.query(`DROP TABLE "carrier_product"`);
   }

}
