import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P3.S4 (ADR 0009 §9, D3409, D3411, D3432): the COD read model `cod_order` (claim unique per business on the quote
 * hash, order number unique per business once assigned, the list keyset and the phone lookup), its lines
 * `cod_order_item` referencing their order by `(businessId, storeId, codOrderId)` with ON DELETE CASCADE, the per-store
 * status counts `order_counter` and the held intakes `intake_hold`. Not partitioned (ADR 0016). Tables only.
 */
export class OrderIntake1795800000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "cod_order" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "orderId" integer NOT NULL, "orderNumber" text, "status" text NOT NULL, "isSpam" boolean NOT NULL DEFAULT false, "assigneeId" bigint, "wilayaCode" text NOT NULL, "communeOns" integer NOT NULL, "deliveryType" text NOT NULL, "phoneE164" text NOT NULL, "customerName" text NOT NULL, "itemCount" integer NOT NULL, "total" integer NOT NULL, "discountTotal" integer NOT NULL, "hasDiscount" boolean NOT NULL, "offerIds" bigint array NOT NULL, "source" text NOT NULL, "channel" text NOT NULL, "attribution" jsonb, "deviceId" uuid, "pageMs" integer, "formMs" integer, "fbp" text, "signals" text array NOT NULL, "carrierAccountId" bigint, "trackingStatus" text, "lastStatusAt" TIMESTAMP WITH TIME ZONE NOT NULL, "scheduledAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "statusSince" TIMESTAMP WITH TIME ZONE NOT NULL, "searchText" text NOT NULL, "quoteHash" text NOT NULL, "buyerOrdersBefore" integer NOT NULL, "appliedOffers" jsonb NOT NULL, CONSTRAINT "CHK_cod_order_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_5022860d99c674825b8c16d0ea3" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_154ccc7e8042f87be3b4ca9406" ON "cod_order" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_a65408738361e97ef9f683512a" ON "cod_order" ("orderId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_3d4630a369f76f56ca471bfce0" ON "cod_order" ("businessId", "storeId", "status", "createdAt", "id") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_a1befb4a157b3a7be4ea6eab27" ON "cod_order" ("businessId", "phoneE164") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_ea3b640c48911dde9c87d18e98" ON "cod_order" ("businessId", "orderNumber") WHERE "orderNumber" IS NOT NULL`, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_3ebbebdf527c55e50ff390830d" ON "cod_order" ("businessId", "quoteHash") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_1f7508589443915955b3c562c4" ON "cod_order" ("businessId", "storeId", "id") `, undefined);
        await queryRunner.query(`CREATE TABLE "cod_order_item" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "variantId" integer NOT NULL, "quantity" integer NOT NULL, "unitPrice" integer NOT NULL, "totalPrice" integer NOT NULL, "offerIds" bigint array NOT NULL, CONSTRAINT "CHK_cod_order_item_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_d9fa8fa464e9a1df36d6872b1c2" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_016dd1f50fbcc9a68b56b71c49" ON "cod_order_item" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_af3f325d9bb5997b8011ab5572" ON "cod_order_item" ("businessId", "storeId", "codOrderId") `, undefined);
        await queryRunner.query(`CREATE TABLE "intake_hold" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "quoteHash" text NOT NULL, "deviceId" uuid NOT NULL, "reasons" text array NOT NULL, "signals" text array NOT NULL, "draft" jsonb NOT NULL, "answer" jsonb NOT NULL, "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_intake_hold_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_f7039b493247cee1543ad24f5f2" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_8723eccb801b187021a530eb0c" ON "intake_hold" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_b498ce0d94d6cc1a9239eb2c99" ON "intake_hold" ("businessId", "quoteHash") `, undefined);
        await queryRunner.query(`CREATE TABLE "order_counter" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "status" text NOT NULL, "count" integer NOT NULL DEFAULT '0', CONSTRAINT "CHK_order_counter_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_8e072ff762b7d90905814feb907" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_66676e9ef3996242b916d9c3ff" ON "order_counter" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_2203bc26de53e5ad3a36ddd357" ON "order_counter" ("businessId", "storeId", "status") `, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order_item" ADD CONSTRAINT "FK_af3f325d9bb5997b8011ab55720" FOREIGN KEY ("businessId", "storeId", "codOrderId") REFERENCES "cod_order"("businessId","storeId","id") ON DELETE CASCADE ON UPDATE NO ACTION`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "cod_order_item" DROP CONSTRAINT "FK_af3f325d9bb5997b8011ab55720"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_2203bc26de53e5ad3a36ddd357"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_66676e9ef3996242b916d9c3ff"`, undefined);
        await queryRunner.query(`DROP TABLE "order_counter"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_b498ce0d94d6cc1a9239eb2c99"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_8723eccb801b187021a530eb0c"`, undefined);
        await queryRunner.query(`DROP TABLE "intake_hold"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_af3f325d9bb5997b8011ab5572"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_016dd1f50fbcc9a68b56b71c49"`, undefined);
        await queryRunner.query(`DROP TABLE "cod_order_item"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_1f7508589443915955b3c562c4"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_3ebbebdf527c55e50ff390830d"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_ea3b640c48911dde9c87d18e98"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_a1befb4a157b3a7be4ea6eab27"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_3d4630a369f76f56ca471bfce0"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_a65408738361e97ef9f683512a"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_154ccc7e8042f87be3b4ca9406"`, undefined);
        await queryRunner.query(`DROP TABLE "cod_order"`, undefined);
   }

}
