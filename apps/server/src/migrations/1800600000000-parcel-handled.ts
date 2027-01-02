import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ParcelHandled1800600000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "parcel" ADD "handledAt" TIMESTAMP WITH TIME ZONE, ADD CONSTRAINT "CHK_parcel_handled" CHECK ("handledAt" IS NULL OR ("foundNumber" IS NOT NULL AND "ownOrderId" IS NULL)) NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" DROP CONSTRAINT "CHK_parcel_handled", DROP COLUMN "handledAt"`);
  }
}
