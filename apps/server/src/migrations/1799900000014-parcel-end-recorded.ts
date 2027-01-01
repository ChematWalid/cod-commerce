import type { MigrationInterface, QueryRunner } from 'typeorm';

const TIME_OF_THE_EVENT_THAT_TOLD_IT = `SELECT MIN(event."recordedAt") FROM "parcel_event" event
      WHERE event."businessId" = ended."businessId" AND event."parcelId" = ended."parcelId"
        AND event."kind" = 'status' AND event."status" = ended."end" AND event."source" = ended."source"
        AND event."occurredAt" = ended."endedAt"
        AND event."recordedAt" >= COALESCE((
          SELECT correction."correctedAt" FROM "parcel_end_correction" correction
          WHERE correction."businessId" = ended."businessId" AND correction."id" = ended."afterCorrectionId"
        ), '-infinity')`;
const TIME_IN_THE_ID = `to_timestamp(((ended."id" >> 22) + 1735689600000) / 1000.0)`;

export class ParcelEndRecorded1799900000014 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "parcel_end" ADD "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `UPDATE "parcel_end" ended SET "recordedAt" = COALESCE((${TIME_OF_THE_EVENT_THAT_TOLD_IT}), ${TIME_IN_THE_ID})`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel_end" DROP COLUMN "recordedAt"`);
  }
}
