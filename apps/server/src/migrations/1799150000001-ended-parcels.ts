import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EndedParcels1799150000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.recordTheEndOfEveryEndedParcel(queryRunner);
    await this.nameTheEndOnItsOrder(queryRunner);
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }

  private async recordTheEndOfEveryEndedParcel(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "parcel_end" ("id", "businessId", "storeId", "codOrderId", "parcelId", "end", "endedAt", "source", "rawStatus", "actorId", "stageBefore")
       SELECT ending."id", parcel."businessId", parcel."storeId", parcel."codOrderId", parcel."id", parcel."trackingStatus",
         ending."occurredAt", ending."source", ending."rawStatus", ending."actorId", earlier."status"
       FROM "parcel" parcel
       LEFT JOIN LATERAL (
         SELECT event.* FROM "parcel_event" event
         WHERE event."businessId" = parcel."businessId" AND event."parcelId" = parcel."id"
           AND event."kind" = 'status' AND event."status" = parcel."trackingStatus"
         ORDER BY event."recordedAt", event."id" LIMIT 1
       ) ending ON true
       LEFT JOIN LATERAL (
         SELECT event."status" FROM "parcel_event" event
         WHERE event."businessId" = parcel."businessId" AND event."parcelId" = parcel."id"
           AND event."kind" = 'status' AND event."status" IS NOT NULL
           AND (event."recordedAt", event."id") < (ending."recordedAt", ending."id")
         ORDER BY event."recordedAt" DESC, event."id" DESC LIMIT 1
       ) earlier ON true
       WHERE parcel."trackingStatus" IN ('delivered', 'returned')
       ORDER BY parcel."id"
       ON CONFLICT ("businessId", "parcelId") DO NOTHING`,
    );
  }

  private async nameTheEndOnItsOrder(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `WITH ended AS (
         SELECT cod."id", parcel_end."id" AS "endId"
         FROM "cod_order" cod
         JOIN "parcel_end" ON parcel_end."businessId" = cod."businessId" AND parcel_end."codOrderId" = cod."id"
         WHERE cod."endId" IS NULL
         ORDER BY cod."id" FOR UPDATE OF cod
       )
       UPDATE "cod_order" SET "endId" = ended."endId" FROM ended WHERE "cod_order"."id" = ended."id"`,
    );
  }
}
