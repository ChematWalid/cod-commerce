import type { MigrationInterface, QueryRunner } from 'typeorm';

/** P5.S2 (D5217): `parcel_label_job`, one PDF of parcel labels the `documents` worker makes. */
export class ParcelLabelJob1798000000003 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "parcel_label_job" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "status" text NOT NULL, "orderIds" jsonb NOT NULL, "requestedByUserId" bigint NOT NULL, "requestedChannelId" bigint NOT NULL, "errorCode" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_parcel_label_job_status" CHECK ("status" IN ('queued', 'running', 'done', 'failed')), CONSTRAINT "PK_c49834e9a8b683dbcb1e7eaf18e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_44dc17463e297a26b7c8e7c0b6" ON "parcel_label_job" ("businessId") `);
        await queryRunner.query(`CREATE INDEX "parcel_label_job_open" ON "parcel_label_job" ("updatedAt", "id") WHERE "status" IN ('queued', 'running')`);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."parcel_label_job_open"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_44dc17463e297a26b7c8e7c0b6"`);
        await queryRunner.query(`DROP TABLE "parcel_label_job"`);
   }

}
