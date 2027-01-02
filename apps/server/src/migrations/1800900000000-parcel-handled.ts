import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class ParcelHandled1800900000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "parcel" ADD "handledAt" TIMESTAMP WITH TIME ZONE, ADD CONSTRAINT "CHK_parcel_handled" CHECK ("handledAt" IS NULL OR ("foundNumber" IS NOT NULL AND "ownOrderId" IS NULL)) NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'ParcelHandled1800900000000',
      lost: 'which found parcels were dealt with by hand',
      when: ['"parcel" WHERE "handledAt" IS NOT NULL'],
    });
    await queryRunner.query(`ALTER TABLE "parcel" DROP CONSTRAINT "CHK_parcel_handled", DROP COLUMN "handledAt"`);
  }
}
