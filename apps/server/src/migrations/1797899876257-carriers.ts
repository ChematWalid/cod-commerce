import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * P5.S1 (D5105, D5109, D5117, D5119, D5120): the carrier accounts, dispatch batches and parcels.
 * - Every `store.defaultCarrierId` is cleared: no valid id can exist before `carrier_account` does (issue 292).
 * - `cod_order` gains two nullable columns: metadata-only, no table rewrite. They come last, so the lock they take on
 *   the table is held only until the commit that follows.
 * Before `down`, stop new dispatches and let the queue drain until no parcel is `dispatching`: a carrier may be making
 * one, and its row is all that says so.
 * `down` cannot restore the cleared ids, which pointed at nothing, and it drops the accounts and parcels with their
 * tables, so it clears the stores' defaults again. `cod_order` comes after `parcel`, as in the transaction that ships.
 * It then deletes the carrier credentials, which the release before would list: it knows no internal provider. Last,
 * because the drop waits for a connect that is still saving, whose credential must go too.
 */
export class Carriers1797899876257 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "carrier_account" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "system" text NOT NULL, "name" text NOT NULL, "status" text NOT NULL, "autoValidate" boolean NOT NULL, "writeOpeningNote" boolean NOT NULL, "openingAllowed" boolean NOT NULL, "overweightAllowanceKg" integer, "overweightRate" integer, "volumetricAllowance" integer, "returnFeeHome" integer, "returnFeeDesk" integer, "config" jsonb NOT NULL, "assigneeId" bigint, "webhookKey" text NOT NULL, "credentialsVersion" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_carrier_account_status" CHECK ("status" IN ('active', 'auth_failed')), CONSTRAINT "CHK_carrier_account_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_b22b8f2cc556042c85753124c79" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_e2a7d205142f185c5712524302" ON "carrier_account" ("businessId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "carrier_account_webhook_key" ON "carrier_account" ("webhookKey") `, undefined);
        await queryRunner.query(`CREATE TABLE "dispatch_batch" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "carrierAccountId" bigint, "requestedById" bigint, "preflightFailures" jsonb NOT NULL, "parcelIds" bigint array NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "CHK_dispatch_batch_business" CHECK ("storeId" IS NULL), CONSTRAINT "PK_92789141649731f10d1a38c3a65" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_f5f2a8ad56bf297067f377584c" ON "dispatch_batch" ("businessId") `, undefined);
        await queryRunner.query(`CREATE TABLE "parcel" ("businessId" bigint NOT NULL, "storeId" bigint, "id" bigint NOT NULL, "codOrderId" bigint NOT NULL, "orderId" bigint NOT NULL, "carrierAccountId" bigint NOT NULL, "batchId" bigint NOT NULL, "reference" text NOT NULL, "state" text NOT NULL, "reason" text, "reasonDetail" text, "trackingNumber" text, "carrierParcelId" text, "trackingStatus" text, "fulfilmentId" bigint, "openingAllowed" boolean NOT NULL, "inputHash" text, "loginStamp" text, "attempts" integer NOT NULL DEFAULT '0', "callStartedAt" TIMESTAMP WITH TIME ZONE, "claimedUntil" TIMESTAMP WITH TIME ZONE, "nextAttemptAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "stateAt" TIMESTAMP WITH TIME ZONE NOT NULL, "dispatchedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_parcel_state" CHECK ("state" IN ('dispatching', 'dispatched', 'failed')), CONSTRAINT "CHK_parcel_store" CHECK ("storeId" IS NOT NULL), CONSTRAINT "PK_c01e9fed31b7433a00942d506b1" PRIMARY KEY ("id"))`, undefined);
        await queryRunner.query(`CREATE INDEX "IDX_4bdb0d21036477ed2175ea0588" ON "parcel" ("businessId") `, undefined);
        await queryRunner.query(`CREATE INDEX "parcel_dispatching" ON "parcel" ("state", "stateAt") WHERE "state" = 'dispatching'`, undefined);
        await queryRunner.query(`CREATE INDEX "parcel_order" ON "parcel" ("businessId", "codOrderId") `, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "parcel_live_tracking" ON "parcel" ("businessId", "carrierAccountId", "trackingNumber") WHERE "state" IN ('dispatching', 'dispatched')`, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX "parcel_live_order" ON "parcel" ("businessId", "codOrderId") WHERE "state" IN ('dispatching', 'dispatched')`, undefined);
        await queryRunner.query(`UPDATE "store" SET "defaultCarrierId" = NULL WHERE "defaultCarrierId" IS NOT NULL`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "trackingNumber" text`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" ADD "dispatchedAt" TIMESTAMP WITH TIME ZONE`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."parcel_live_order"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."parcel_live_tracking"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."parcel_order"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."parcel_dispatching"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_4bdb0d21036477ed2175ea0588"`, undefined);
        await queryRunner.query(`DROP TABLE "parcel"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_f5f2a8ad56bf297067f377584c"`, undefined);
        await queryRunner.query(`DROP TABLE "dispatch_batch"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."carrier_account_webhook_key"`, undefined);
        await queryRunner.query(`DROP INDEX "public"."IDX_e2a7d205142f185c5712524302"`, undefined);
        await queryRunner.query(`DROP TABLE "carrier_account"`, undefined);
        await queryRunner.query(`UPDATE "store" SET "defaultCarrierId" = NULL WHERE "defaultCarrierId" IS NOT NULL`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "dispatchedAt"`, undefined);
        await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "trackingNumber"`, undefined);
        await queryRunner.query(`DELETE FROM "tenant_secret" WHERE "provider" = 'carrier'`, undefined);
   }

}
