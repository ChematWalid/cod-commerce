import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S3 (D4303, D4307, D4310): what the order detail records.
 * - `order_custom_field`: a business's custom order fields, key unique per business.
 * - `order_manual_discount`: an agent's discount on one order, amount > 0, referencing the order with its whole scope
 *   and deleted with it. Both tables are new and empty, so their indexes are built here; the foreign key validates no
 *   row and holds `cod_order`'s lock only for the catalogue change.
 * - `cod_order.shippingPriceSource` (nullable, no default) and `customFieldValues` (constant default `{}`): metadata-only
 *   on Postgres 11+, no table rewrite. No index on `cod_order` here (ADR 0016 §5).
 */
export class OrderDetail1796100000001 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "order_custom_field" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "key" text NOT NULL, "label" jsonb NOT NULL, "kind" text NOT NULL, "options" jsonb, "required" boolean NOT NULL DEFAULT false, "active" boolean NOT NULL DEFAULT true, "sortOrder" integer NOT NULL DEFAULT '0', CONSTRAINT "CHK_order_custom_field_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_0f1f381e98e9ddce19da89f1de1" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_25317d7c8e726c1068c9a58a91" ON "order_custom_field" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_0ef394745d6c679c6a657a99e7" ON "order_custom_field" ("businessId", "key") `, undefined);
        await queryRunner.query(`CREATE TABLE "order_manual_discount" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "amount" integer NOT NULL, "note" character varying(200) NOT NULL, "actorId" integer NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_order_manual_discount_amount" CHECK ("amount" > 0), CONSTRAINT "CHK_order_manual_discount_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_fa5f421571509a2d1943c7c149e" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_0558d9b931d08f0b534658e491" ON "order_manual_discount" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_077252ca912f424a4aacc52f3e" ON "order_manual_discount" ("businessId", "storeId", "codOrderId") `, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "shippingPriceSource" text`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "customFieldValues" jsonb NOT NULL DEFAULT '{}'`, undefined);
        await queryRunner.query(`ALTER TABLE "order_manual_discount" ADD CONSTRAINT "FK_077252ca912f424a4aacc52f3e7" FOREIGN KEY ("businessId", "storeId", "codOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "order_manual_discount" DROP CONSTRAINT "FK_077252ca912f424a4aacc52f3e7"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "customFieldValues"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "shippingPriceSource"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_077252ca912f424a4aacc52f3e"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_0558d9b931d08f0b534658e491"`, undefined);
        await queryRunner.query(`DROP TABLE "order_manual_discount"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_0ef394745d6c679c6a657a99e7"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_25317d7c8e726c1068c9a58a91"`, undefined);
        await queryRunner.query(`DROP TABLE "order_custom_field"`, undefined);
   }

}
