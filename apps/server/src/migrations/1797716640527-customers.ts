import type { MigrationInterface, QueryRunner } from "typeorm";

export class Customers1797716640527 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "cod_customer" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "phoneE164" text NOT NULL, "name" text, "wilayaCode" text, "communeOns" integer, "ordersCount" integer NOT NULL DEFAULT '0', "inProgressCount" integer NOT NULL DEFAULT '0', "deliveredCount" integer NOT NULL DEFAULT '0', "returnedCount" integer NOT NULL DEFAULT '0', "canceledCount" integer NOT NULL DEFAULT '0', "spent" integer NOT NULL DEFAULT '0', "firstOrderAt" TIMESTAMP WITH TIME ZONE, "lastOrderAt" TIMESTAMP WITH TIME ZONE, "lastReturnedAt" TIMESTAMP WITH TIME ZONE, "storeIds" bigint array NOT NULL DEFAULT '{}', "internalNote" text NOT NULL DEFAULT '', "isBanned" boolean NOT NULL DEFAULT false, "banReason" text, "bannedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_cod_customer_business_wide" CHECK ("storeId" IS NULL), CONSTRAINT "PK_9174c43342c04b53f46dbd69229" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_b56264030f9d6761de9aead9e1" ON "cod_customer" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_cod_customer_business_phone" ON "cod_customer" ("businessId", "phoneE164") `, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_cod_customer_business_phone"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_b56264030f9d6761de9aead9e1"`, undefined);
        await queryRunner.query(`DROP TABLE "cod_customer"`, undefined);
   }

}
