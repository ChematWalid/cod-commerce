import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Issue 715: how often in a row a carrier said it has no such parcel. Metadata only, no rewrite. */
export class ParcelUnknownChecks1798700000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" ADD "unknownChecks" integer NOT NULL DEFAULT 0`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "unknownChecks"`);
  }
}
