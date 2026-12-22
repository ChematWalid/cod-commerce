import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P5.S2: the parcel history (partitioned; a literal copy of `PARCEL_EVENT_SCHEMA`), its dedupe keys, and the columns
 * tracking adds to `parcel` and `cod_order` (nullable or constant default: metadata-only). `down` drops the history.
 */
export class Tracking1798000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "parcel_event" (
    "businessId" bigint NOT NULL,
    "storeId" bigint,
    "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "id" bigint NOT NULL,
    "parcelId" bigint NOT NULL,
    "codOrderId" bigint NOT NULL,
    "kind" text NOT NULL,
    "status" text,
    "rawStatus" text,
    "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "source" text NOT NULL,
    "actorId" integer,
    "note" text,
    "driverPhone" text,
    CONSTRAINT "CHK_parcel_event_store" CHECK ("storeId" IS NOT NULL),
    PRIMARY KEY ("recordedAt", "id")
  ) PARTITION BY RANGE ("recordedAt")`);
    await queryRunner.query(`CREATE INDEX "IDX_parcel_event_parcel_time" ON "parcel_event" ("businessId", "parcelId", "recordedAt")`);
    await queryRunner.query(`CREATE TABLE "parcel_event_key" ("businessId" bigint NOT NULL, "storeId" bigint, "parcelId" bigint NOT NULL, "eventKey" text NOT NULL, "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_d40dc697831974f25519e026319" PRIMARY KEY ("parcelId", "eventKey"))`);
    await queryRunner.query(`CREATE INDEX "IDX_6081a953d443317d340e6183c3" ON "parcel_event_key" ("businessId")`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "lastEventAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "rawStatus" text`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "undispatchedAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP CONSTRAINT "CHK_parcel_state"`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD CONSTRAINT "CHK_parcel_state" CHECK ("state" IN ('dispatching', 'dispatched', 'failed', 'undispatched'))`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "rawTrackingStatus" text`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "trackingStatusSince" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "deliveredAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "returnedAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "lateSince" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "labelStatusId" bigint`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "payoutState" text`);
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "hasCourierNotes" boolean NOT NULL DEFAULT false`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "rawTrackingStatus"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "trackingStatusSince"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "deliveredAt"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "returnedAt"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "lateSince"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "labelStatusId"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "payoutState"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "hasCourierNotes"`);
    await queryRunner.query(`UPDATE "parcel" SET "state" = 'failed' WHERE "state" = 'undispatched'`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP CONSTRAINT "CHK_parcel_state"`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD CONSTRAINT "CHK_parcel_state" CHECK ("state" IN ('dispatching', 'dispatched', 'failed'))`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "lastEventAt"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "rawStatus"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "undispatchedAt"`);
    await queryRunner.query(`DROP TABLE "parcel_event_key"`);
    await queryRunner.query(`DROP TABLE "parcel_event"`);
  }
}
