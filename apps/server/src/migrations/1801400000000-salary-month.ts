import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

export class SalaryMonth1801400000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "salary_payment" ADD "month" character varying(7), ADD "afterPaymentId" bigint`);
    await queryRunner.query(`UPDATE "salary_payment" SET "month" = to_char("paidAt" AT TIME ZONE 'Africa/Algiers', 'YYYY-MM')`);
    await queryRunner.query(`UPDATE "salary_payment" AS paid SET "afterPaymentId" = earlier."before"
      FROM (
        SELECT "id", lag("id") OVER (PARTITION BY "businessId", "memberId", "month" ORDER BY "paidAt", "id") AS "before"
        FROM "salary_payment"
      ) AS earlier
      WHERE earlier."id" = paid."id" AND earlier."before" IS NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "salary_payment" ALTER COLUMN "month" SET NOT NULL, ADD CONSTRAINT "CHK_salary_payment_month" CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_salary_payment_first_of_month" ON "salary_payment" ("businessId", "memberId", "month") WHERE "afterPaymentId" IS NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_salary_payment_after" ON "salary_payment" ("businessId", "afterPaymentId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'SalaryMonth1801400000000',
      lost: 'the months salaries were paid for',
      when: [`"salary_payment" WHERE "month" <> to_char("paidAt" AT TIME ZONE 'Africa/Algiers', 'YYYY-MM')`],
    });
    await queryRunner.query(`DROP INDEX "UQ_salary_payment_after"`);
    await queryRunner.query(`DROP INDEX "UQ_salary_payment_first_of_month"`);
    await queryRunner.query(
      `ALTER TABLE "salary_payment" DROP CONSTRAINT "CHK_salary_payment_month", DROP COLUMN "afterPaymentId", DROP COLUMN "month"`,
    );
  }
}
