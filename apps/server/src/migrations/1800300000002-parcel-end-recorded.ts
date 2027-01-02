import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const TIME_OF_THE_EVENT_THAT_TOLD_IT = `SELECT MIN(event."recordedAt") FROM "parcel_event" event
      WHERE event."businessId" = ended."businessId" AND event."parcelId" = ended."parcelId"
        AND event."kind" = 'status' AND event."status" = ended."end" AND event."source" = ended."source"
        AND event."occurredAt" = ended."endedAt"
        AND event."recordedAt" >= COALESCE((
          SELECT correction."correctedAt" FROM "parcel_end_correction" correction
          WHERE correction."businessId" = ended."businessId" AND correction."id" = ended."afterCorrectionId"
        ), '-infinity')`;
const TIME_IN_THE_ID = `to_timestamp(((ended."id" >> 22) + 1735689600000) / 1000.0)`;
const ENDS_TOLD_AT_A_TIME_KEPT_NOWHERE_ELSE = `"parcel_end" ended
      WHERE ended."recordedAt" <> COALESCE((${TIME_OF_THE_EVENT_THAT_TOLD_IT}), ${TIME_IN_THE_ID})`;

export class ParcelEndRecorded1800300000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "parcel_end" ADD "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `UPDATE "parcel_end" ended SET "recordedAt" = COALESCE((${TIME_OF_THE_EVENT_THAT_TOLD_IT}), ${TIME_IN_THE_ID})`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'ParcelEndRecorded1800300000002',
      lost: 'when the ends of parcels were told, where no event is left that says it',
      when: [ENDS_TOLD_AT_A_TIME_KEPT_NOWHERE_ELSE],
    });
    await queryRunner.query(`ALTER TABLE "parcel_end" DROP COLUMN "recordedAt"`);
  }
}
