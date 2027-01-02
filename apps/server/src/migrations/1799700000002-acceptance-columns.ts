import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class AcceptanceColumns1799700000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cod_order" ADD "acceptanceVersion" bigint`);
    await queryRunner.query(`ALTER TABLE "return_record_line" ADD "isPaidFirst" boolean NOT NULL DEFAULT false`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'AcceptanceColumns1799700000002',
      lost: 'which units of a return members took as the paid ones',
      when: ['"return_record_line" WHERE "isPaidFirst"'],
    });
    await queryRunner.query(`ALTER TABLE "return_record_line" DROP COLUMN "isPaidFirst"`);
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN "acceptanceVersion"`);
  }
}
