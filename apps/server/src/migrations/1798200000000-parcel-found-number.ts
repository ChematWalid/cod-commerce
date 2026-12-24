import type { MigrationInterface, QueryRunner } from 'typeorm';

/** P5: when a parcel never confirmed was last looked up, and the number found for it (issue 662). Metadata only. */
export class ParcelFoundNumber1798200000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "parcel" ADD "foundNumber" text`);
        await queryRunner.query(`ALTER TABLE "parcel" ADD "lookupAt" TIMESTAMP WITH TIME ZONE`);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "lookupAt"`);
        await queryRunner.query(`ALTER TABLE "parcel" DROP COLUMN "foundNumber"`);
   }

}
