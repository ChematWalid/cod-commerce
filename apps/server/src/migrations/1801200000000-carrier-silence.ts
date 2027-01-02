import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class CarrierSilence1801200000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "carrier_account" ADD "silentSince" TIMESTAMP WITH TIME ZONE, ADD "unansweredAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "carrier_account" ADD CONSTRAINT "CHK_carrier_account_silence" CHECK (("silentSince" IS NULL) = ("unansweredAt" IS NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'CarrierSilence1801200000000',
      lost: 'since when a carrier is silent',
      when: ['"carrier_account" WHERE "silentSince" IS NOT NULL'],
    });
    await queryRunner.query(`ALTER TABLE "carrier_account" DROP COLUMN "unansweredAt", DROP COLUMN "silentSince"`);
  }
}
