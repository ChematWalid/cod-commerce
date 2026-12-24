import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P5.S4: whether an account's credentials were ever checked, and the state of its price sync. Metadata only, no table
 * rewrite. Accounts connected before count as checked, and their prices are not due until someone asks.
 */
export class CarrierAccountChecks1798100000000 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "carrier_account" ADD "credentialsUnchecked" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "carrier_account" ADD "pricesDueAt" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "carrier_account" ADD "pricesSyncedAt" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "carrier_account" ADD "pricesProblem" text`);
   }

   public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "carrier_account" DROP COLUMN "pricesProblem"`);
        await queryRunner.query(`ALTER TABLE "carrier_account" DROP COLUMN "pricesSyncedAt"`);
        await queryRunner.query(`ALTER TABLE "carrier_account" DROP COLUMN "pricesDueAt"`);
        await queryRunner.query(`ALTER TABLE "carrier_account" DROP COLUMN "credentialsUnchecked"`);
   }

}
