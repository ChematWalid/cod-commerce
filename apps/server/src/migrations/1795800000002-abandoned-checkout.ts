import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P3.S4b (D3422, D3432): `abandoned_checkout`, one row per business, store, device and buyer phone (the upsert's
 * conflict target), with the merchant list keyset and the 90-day purge's `(businessId, updatedAt)` index. Items only,
 * no client totals. Not partitioned. Table only.
 */
export class AbandonedCheckout1795800000002 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "abandoned_checkout" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "deviceId" uuid NOT NULL, "phoneE164" text NOT NULL, "customerName" text NOT NULL, "wilayaCode" text NOT NULL, "communeOns" integer NOT NULL, "address" text, "stopdesk" boolean NOT NULL, "items" jsonb NOT NULL, "fbp" text, "status" text NOT NULL, "convertedOrderId" bigint, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_abandoned_checkout_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_c72a6095919c2bb40cdc4e67586" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_525fd9a0e526c03599e24797d1" ON "abandoned_checkout" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_232a7f23d523d0b8323a605de2" ON "abandoned_checkout" ("businessId", "updatedAt") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_38912e8bace91bb7c07f3ce05d" ON "abandoned_checkout" ("businessId", "storeId", "status", "createdAt", "id") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_7049a9a61a2b104a87ee11b58d" ON "abandoned_checkout" ("businessId", "storeId", "deviceId", "phoneE164") `, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_7049a9a61a2b104a87ee11b58d"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_38912e8bace91bb7c07f3ce05d"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_232a7f23d523d0b8323a605de2"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_525fd9a0e526c03599e24797d1"`, undefined);
        await queryRunner.query(`DROP TABLE "abandoned_checkout"`, undefined);
   }

}
