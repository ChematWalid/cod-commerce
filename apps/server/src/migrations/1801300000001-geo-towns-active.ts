import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GeoTownsActive1801300000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "geo_town" ADD "isActive" boolean NOT NULL DEFAULT true`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "geo_town" DROP COLUMN "isActive"`);
  }
}
