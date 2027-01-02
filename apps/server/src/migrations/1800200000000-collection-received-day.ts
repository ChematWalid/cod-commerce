import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CollectionReceivedDay1800200000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "carrier_collection" ADD "occurredAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`UPDATE "carrier_collection" SET "occurredAt" = "createdAt"`);
    await queryRunner.query(`ALTER TABLE "carrier_collection" ALTER COLUMN "occurredAt" SET NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "carrier_collection" DROP COLUMN "occurredAt"`);
  }
}
