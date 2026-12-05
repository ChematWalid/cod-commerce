import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S3 (D4300, issue 496): `dashboard_order_request`, one claimed idempotency key of a dashboard create or duplicate
 * per business (unique `(businessId, key)`, the claim's `ON CONFLICT` target); `codOrderId` is filled once placed. A new,
 * empty table, so its indexes are built in the migration's transaction.
 */
export class DashboardOrderRequest1796100000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "dashboard_order_request" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "key" uuid NOT NULL, "bodyHash" text NOT NULL, "codOrderId" bigint, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_dashboard_order_request_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_f67f156124b80796cc624d8718f" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_2f864aae75fa466b2c05c909e6" ON "dashboard_order_request" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_dashboard_order_request_key" ON "dashboard_order_request" ("businessId", "key") `, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."UQ_dashboard_order_request_key"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_2f864aae75fa466b2c05c909e6"`, undefined);
        await queryRunner.query(`DROP TABLE "dashboard_order_request"`, undefined);
   }

}
