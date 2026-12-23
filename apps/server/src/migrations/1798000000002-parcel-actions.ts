import type { MigrationInterface, QueryRunner } from 'typeorm';

/** P5.S2: what is asked of a carrier about its parcels (D5206). */
export class ParcelActions1798000000002 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "parcel_action" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "batchId" bigint NOT NULL, "groupId" bigint NOT NULL, "parcelId" bigint NOT NULL, "carrierAccountId" bigint NOT NULL, "kind" text NOT NULL, "status" text NOT NULL, "code" text, "attempts" integer NOT NULL DEFAULT '0', "claimedUntil" TIMESTAMP WITH TIME ZONE, "nextAttemptAt" TIMESTAMP WITH TIME ZONE, "carrierOutcome" jsonb, "requestedById" bigint, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "settledAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_parcel_action_status" CHECK ("status" IN ('open', 'done', 'refused', 'failed')), CONSTRAINT "CHK_parcel_action_kind" CHECK ("kind" IN ('undispatch', 'validate', 'refresh')), CONSTRAINT "CHK_parcel_action_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_fc8161039112474fa08eeb664ac" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_4340f4cfebbd4719f30a5a336c" ON "parcel_action" ("businessId") `);
        await queryRunner.query(`CREATE INDEX "parcel_action_batch" ON "parcel_action" ("businessId", "batchId") `);
        await queryRunner.query(`CREATE INDEX "parcel_action_open" ON "parcel_action" ("createdAt", "groupId") WHERE "status" = 'open'`);
        await queryRunner.query(`CREATE UNIQUE INDEX "parcel_action_open_refresh" ON "parcel_action" ("businessId", "parcelId") WHERE "status" = 'open' AND "kind" = 'refresh'`);
        await queryRunner.query(`CREATE UNIQUE INDEX "parcel_action_open_change" ON "parcel_action" ("businessId", "parcelId") WHERE "status" = 'open' AND "kind" <> 'refresh'`);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."parcel_action_open_change"`);
        await queryRunner.query(`DROP INDEX "public"."parcel_action_open_refresh"`);
        await queryRunner.query(`DROP INDEX "public"."parcel_action_open"`);
        await queryRunner.query(`DROP INDEX "public"."parcel_action_batch"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_4340f4cfebbd4719f30a5a336c"`);
        await queryRunner.query(`DROP TABLE "parcel_action"`);
   }

}
