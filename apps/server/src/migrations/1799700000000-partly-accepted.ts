import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const KIND = 'CHK_return_record_kind';

export class PartlyAccepted1799700000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cod_order" ADD "acceptanceId" bigint, ADD CONSTRAINT "CHK_cod_order_acceptance" CHECK (("acceptanceId" IS NOT NULL)::int = num_nonnulls("acceptedTotal", "returnedCash")) NOT VALID, ADD CONSTRAINT "CHK_cod_order_accepted_delivered" CHECK ("acceptedTotal" IS NULL OR ("lostAt" IS NULL AND ("deliveredAt" IS NOT NULL OR ("status" = 'Delivered' AND "returnedAt" IS NULL)))) NOT VALID, ADD CONSTRAINT "CHK_cod_order_cash_came_back" CHECK ("returnedCash" IS NULL OR ("returnedAt" IS NOT NULL AND "deliveredAt" IS NULL AND "lostAt" IS NULL)) NOT VALID`,
    );
    await queryRunner.query(
      `ALTER TABLE "return_record" DROP CONSTRAINT "${KIND}", ADD CONSTRAINT "${KIND}" CHECK ("kind" IN ('undelivered', 'after-delivery', 'exchange', 'refused')) NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'PartlyAccepted1799700000000',
      lost: 'which orders hold a recorded acceptance',
      when: ['"cod_order" WHERE "acceptanceId" IS NOT NULL'],
    });
    await queryRunner.query(
      `ALTER TABLE "return_record" DROP CONSTRAINT "${KIND}", ADD CONSTRAINT "${KIND}" CHECK ("kind" IN ('undelivered', 'after-delivery', 'exchange'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "cod_order" DROP CONSTRAINT "CHK_cod_order_cash_came_back", DROP CONSTRAINT "CHK_cod_order_accepted_delivered", DROP CONSTRAINT "CHK_cod_order_acceptance", DROP COLUMN "acceptanceId"`,
    );
  }
}
