import type { MigrationInterface, QueryRunner } from 'typeorm';

/** P5.S5: when a parcel is checked at its carrier next, and what the last checks came to. Metadata only, no rewrite. */
export class ParcelPolling1798400000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" ADD "nextCheckAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "lastCheckedAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "failedChecks" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "parcel" ADD "carrierDeletedAt" TIMESTAMP WITH TIME ZONE`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "carrierDeletedAt"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "failedChecks"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "lastCheckedAt"`);
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "nextCheckAt"`);
  }
}
