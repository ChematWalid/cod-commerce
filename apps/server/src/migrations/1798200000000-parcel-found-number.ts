import type { MigrationInterface, QueryRunner } from 'typeorm';

/** P5: the number a carrier lookup found for a parcel it never confirmed (issue 662). Metadata only, no rewrite. */
export class ParcelFoundNumber1798200000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "parcel" ADD "foundNumber" text`);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "foundNumber"`);
   }

}
