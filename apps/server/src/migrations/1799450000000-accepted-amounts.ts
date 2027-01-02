import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class AcceptedAmounts1799450000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cod_order" ADD "acceptedTotal" integer, ADD "returnedCash" integer, ADD CONSTRAINT "CHK_cod_order_accepted_total" CHECK ("acceptedTotal" BETWEEN 0 AND "total") NOT VALID, ADD CONSTRAINT "CHK_cod_order_returned_cash" CHECK ("returnedCash" > 0 AND "returnedCash" <= "total") NOT VALID`,
    );
    await queryRunner.query(
      `ALTER TABLE "cod_order_item" ADD "acceptedQuantity" integer, ADD CONSTRAINT "CHK_cod_order_item_accepted" CHECK ("acceptedQuantity" BETWEEN 0 AND "quantity") NOT VALID`,
    );
    await queryRunner.query(
      `ALTER TABLE "return_record_item" ADD "refusedQuantity" integer NOT NULL DEFAULT 0, ADD CONSTRAINT "CHK_return_record_item_refused" CHECK ("refusedQuantity" BETWEEN 0 AND "quantity") NOT VALID`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'AcceptedAmounts1799450000000',
      lost: 'what buyers accepted, paid and refused of their orders',
      when: [
        '"cod_order" WHERE num_nonnulls("acceptedTotal", "returnedCash") > 0',
        '"cod_order_item" WHERE "acceptedQuantity" IS NOT NULL',
        '"return_record_item" WHERE "refusedQuantity" > 0',
      ],
    });
    await queryRunner.query(
      `ALTER TABLE "cod_order" DROP CONSTRAINT "CHK_cod_order_returned_cash", DROP CONSTRAINT "CHK_cod_order_accepted_total", DROP COLUMN "returnedCash", DROP COLUMN "acceptedTotal"`,
    );
    await queryRunner.query(
      `ALTER TABLE "cod_order_item" DROP CONSTRAINT "CHK_cod_order_item_accepted", DROP COLUMN "acceptedQuantity"`,
    );
    await queryRunner.query(
      `ALTER TABLE "return_record_item" DROP CONSTRAINT "CHK_return_record_item_refused", DROP COLUMN "refusedQuantity"`,
    );
  }
}
