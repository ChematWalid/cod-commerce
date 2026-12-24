import type { MigrationInterface, QueryRunner } from 'typeorm';

/** D5126: when the carrier said a parcel ended otherwise than a member said. Metadata only, no rewrite. */
export class ParcelDisputed1798800000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" ADD "disputedAt" TIMESTAMP WITH TIME ZONE`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "disputedAt"`);
  }
}
