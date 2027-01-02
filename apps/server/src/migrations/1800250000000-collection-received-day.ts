import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class CollectionReceivedDay1800250000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "carrier_collection" ADD "occurredAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`UPDATE "carrier_collection" SET "occurredAt" = "createdAt"`);
    await queryRunner.query(`ALTER TABLE "carrier_collection" ALTER COLUMN "occurredAt" SET NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'CollectionReceivedDay1800250000000',
      lost: 'the days payouts were received',
      when: ['"carrier_collection" WHERE "occurredAt" <> "createdAt"'],
    });
    await queryRunner.query(`ALTER TABLE "carrier_collection" DROP COLUMN "occurredAt"`);
  }
}
