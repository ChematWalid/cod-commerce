import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AcceptanceColumns1799700000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "acceptanceVersion" bigint`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "acceptanceVersion"`);
  }
}
