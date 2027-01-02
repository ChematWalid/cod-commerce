import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class ParcelNeverSent1799550000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" ADD "neverSentAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "neverSentBy" text`);
    await queryRunner.query(
      `ALTER TABLE "parcel" ADD CONSTRAINT "CHK_parcel_never_sent_by" CHECK ("neverSentBy" IN ('carrier', 'member'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "parcel" ADD CONSTRAINT "CHK_parcel_never_sent" CHECK (("neverSentAt" IS NULL) = ("neverSentBy" IS NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'ParcelNeverSent1799550000000',
      lost: 'which parcels were never sent, and who said so',
      when: ['"parcel" WHERE "neverSentAt" IS NOT NULL'],
    });
    await queryRunner.query(`ALTER TABLE "parcel" DROP CONSTRAINT "CHK_parcel_never_sent"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP CONSTRAINT "CHK_parcel_never_sent_by"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "neverSentBy"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "neverSentAt"`);
  }
}
