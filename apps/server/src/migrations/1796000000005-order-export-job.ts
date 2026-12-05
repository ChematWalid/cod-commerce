import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P4.S2 (D4207, M7 Task 8b): `order_export_job`, one export of a store's orders (`queued → running → done/failed`), copy
 * of catalog-import's `catalog_export_job`. A new, empty table, so its indexes are made in the same transaction.
 */
export class OrderExportJob1796000000005 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "order_export_job" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "status" character varying(32) NOT NULL, "format" character varying(32) NOT NULL, "request" jsonb NOT NULL, "rowCount" integer NOT NULL DEFAULT '0', "actorAdministratorId" integer, "errorCode" character varying(64), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_order_export_job_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_d545b56f9106470f4d3f6760a67" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_91ce5d83c7971f090e54b6b410" ON "order_export_job" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_501ae873c026883c9b9ac5f7e7" ON "order_export_job" ("businessId", "storeId", "createdAt") `, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_e8a5e9a44b89fa68420d7ca7ba" ON "order_export_job" ("status", "updatedAt") `, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_e8a5e9a44b89fa68420d7ca7ba"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_501ae873c026883c9b9ac5f7e7"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_91ce5d83c7971f090e54b6b410"`, undefined);
        await queryRunner.query(`DROP TABLE "order_export_job"`, undefined);
   }

}
