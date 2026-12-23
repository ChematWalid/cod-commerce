import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P5.S3: returns, the units they expect and what became of them (D5300, D5301, D5320), and the exchange columns of
 * `cod_order` (nullable without a default: metadata-only). `down` drops every return.
 */
export class Returns1798300000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "return_record" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "kind" text NOT NULL, "state" text NOT NULL, "parcelId" bigint, "exchangeOrderId" bigint, "openedAt" TIMESTAMP WITH TIME ZONE, "openedById" integer, "processedAt" TIMESTAMP WITH TIME ZONE, "processedById" integer, "conflictAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_return_record_conflict" CHECK ("conflictAt" IS NULL OR ("state" = 'void' AND "kind" = 'exchange')), CONSTRAINT "CHK_return_record_planned" CHECK ("state" <> 'planned' OR ("kind" = 'exchange' AND "openedAt" IS NULL)), CONSTRAINT "CHK_return_record_exchange_other" CHECK ("exchangeOrderId" <> "codOrderId"), CONSTRAINT "CHK_return_record_exchange" CHECK (("exchangeOrderId" IS NOT NULL) = ("kind" = 'exchange')), CONSTRAINT "CHK_return_record_processed" CHECK (("processedAt" IS NOT NULL) = ("state" = 'processed') AND ("state" <> 'processed' OR "processedById" IS NOT NULL)), CONSTRAINT "CHK_return_record_opened" CHECK ("openedAt" IS NOT NULL OR "state" IN ('planned', 'void')), CONSTRAINT "CHK_return_record_state" CHECK ("state" IN ('planned', 'open', 'processed', 'void')), CONSTRAINT "CHK_return_record_kind" CHECK ("kind" IN ('undelivered', 'after-delivery', 'exchange')), CONSTRAINT "CHK_return_record_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_b4c9777c3a5a59ec7e3c3219c2d" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_2b666bd31eac9d8ecd10182ef2" ON "return_record" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "return_record_order" ON "return_record" ("businessId", "codOrderId") `, undefined);
        await queryRunner.query(`CREATE INDEX "return_record_list" ON "return_record" ("businessId", "state", "openedAt", "id") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "return_record_scope" ON "return_record" ("businessId", "storeId", "id") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "return_record_exchange" ON "return_record" ("businessId", "exchangeOrderId") WHERE "exchangeOrderId" IS NOT NULL`, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "return_record_undelivered" ON "return_record" ("businessId", "codOrderId") WHERE "kind" = 'undelivered' AND "state" <> 'void'`, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "return_record_in_progress" ON "return_record" ("businessId", "codOrderId") WHERE "state" IN ('planned', 'open')`, undefined);
        await queryRunner.query(`CREATE TABLE "return_record_item" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "returnId" bigint NOT NULL, "itemId" bigint NOT NULL, "productId" integer, "variantId" integer NOT NULL, "quantity" integer NOT NULL, CONSTRAINT "CHK_return_record_item_quantity" CHECK ("quantity" > 0), CONSTRAINT "CHK_return_record_item_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_b3113894406b09bac7e81fc8ca0" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_6de1ac333d64ded2d7a1821531" ON "return_record_item" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "return_record_item_line" ON "return_record_item" ("businessId", "returnId", "itemId") `, undefined);
        await queryRunner.query(`CREATE TABLE "return_record_line" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "returnId" bigint NOT NULL, "productId" integer, "variantId" integer NOT NULL, "restockQty" integer NOT NULL, "damagedQty" integer NOT NULL, "missingQty" integer NOT NULL, CONSTRAINT "CHK_return_record_line_missing" CHECK ("missingQty" >= 0), CONSTRAINT "CHK_return_record_line_damaged" CHECK ("damagedQty" >= 0), CONSTRAINT "CHK_return_record_line_restock" CHECK ("restockQty" >= 0), CONSTRAINT "CHK_return_record_line_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_ab3ec3f6a11a9950b0bbe5b7488" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_c1c93348e7d0d8ea6c9bb1fca6" ON "return_record_line" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "return_record_line_variant" ON "return_record_line" ("businessId", "returnId", "variantId") `, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "exchangeOfOrderId" bigint`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "exchangeSiblingOrderId" bigint`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "exchangeCredit" integer`, undefined);
        await queryRunner.query(`ALTER TABLE "return_record" ADD CONSTRAINT "FK_a2b85e9c62a80fb0f4629e69c62" FOREIGN KEY ("businessId", "storeId", "codOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`, undefined);
        await queryRunner.query(`ALTER TABLE "return_record" ADD CONSTRAINT "FK_278461c030ffb159a9649f7a3d3" FOREIGN KEY ("businessId", "storeId", "exchangeOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`, undefined);
        await queryRunner.query(`ALTER TABLE "return_record_item" ADD CONSTRAINT "FK_dcf8105578fb8955029cf1138aa" FOREIGN KEY ("businessId", "storeId", "returnId") REFERENCES "return_record"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`, undefined);
        await queryRunner.query(`ALTER TABLE "return_record_line" ADD CONSTRAINT "FK_1ac5a7c9e3d77e872d257a21489" FOREIGN KEY ("businessId", "storeId", "returnId") REFERENCES "return_record"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "return_record_line" DROP CONSTRAINT "FK_1ac5a7c9e3d77e872d257a21489"`, undefined);
        await queryRunner.query(`ALTER TABLE "return_record_item" DROP CONSTRAINT "FK_dcf8105578fb8955029cf1138aa"`, undefined);
        await queryRunner.query(`ALTER TABLE "return_record" DROP CONSTRAINT "FK_278461c030ffb159a9649f7a3d3"`, undefined);
        await queryRunner.query(`ALTER TABLE "return_record" DROP CONSTRAINT "FK_a2b85e9c62a80fb0f4629e69c62"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "exchangeCredit"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "exchangeSiblingOrderId"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "exchangeOfOrderId"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."return_record_line_variant"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_c1c93348e7d0d8ea6c9bb1fca6"`, undefined);
        await queryRunner.query(`DROP TABLE "return_record_line"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."return_record_item_line"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_6de1ac333d64ded2d7a1821531"`, undefined);
        await queryRunner.query(`DROP TABLE "return_record_item"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."return_record_in_progress"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."return_record_undelivered"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."return_record_exchange"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."return_record_scope"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."return_record_list"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."return_record_order"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_2b666bd31eac9d8ecd10182ef2"`, undefined);
        await queryRunner.query(`DROP TABLE "return_record"`, undefined);
   }

}
