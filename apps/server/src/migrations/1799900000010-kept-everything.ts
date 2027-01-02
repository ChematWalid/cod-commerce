import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const ACCEPTANCE = 'CHK_cod_order_acceptance';
const DELIVERED = 'CHK_cod_order_accepted_delivered';
const ON_A_DELIVERY = `"lostAt" IS NULL AND ("deliveredAt" IS NOT NULL OR ("status" = 'Delivered' AND "returnedAt" IS NULL))`;

const checkedBy = async (queryRunner: QueryRunner, acceptance: string, delivered: string): Promise<void> => {
  const replaced = ([name, expression]: readonly [string, string]): string =>
    `DROP CONSTRAINT IF EXISTS "${name}", ADD CONSTRAINT "${name}" CHECK (${expression}) NOT VALID`;
  const checks: readonly (readonly [string, string])[] = [
    [ACCEPTANCE, acceptance],
    [DELIVERED, delivered],
  ];
  await queryRunner.query(`ALTER TABLE "cod_order" ${checks.map(replaced).join(', ')}`);
  await queryRunner.query(`ALTER TABLE "cod_order" VALIDATE CONSTRAINT "${ACCEPTANCE}"`);
  await queryRunner.query(`ALTER TABLE "cod_order" VALIDATE CONSTRAINT "${DELIVERED}"`);
};

export class KeptEverything1799900000010 implements MigrationInterface {
  transaction = false as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cod_order" ADD COLUMN IF NOT EXISTS "keptEverything" boolean NOT NULL DEFAULT false`,
    );
    await checkedBy(
      queryRunner,
      `("acceptanceId" IS NOT NULL)::int = num_nonnulls("acceptedTotal", "returnedCash") + "keptEverything"::int`,
      `("acceptedTotal" IS NULL AND NOT "keptEverything") OR (${ON_A_DELIVERY})`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'KeptEverything1799900000010',
      lost: 'which buyers kept everything they were sent',
      when: ['"cod_order" WHERE "keptEverything"'],
    });
    await checkedBy(
      queryRunner,
      `("acceptanceId" IS NOT NULL)::int = num_nonnulls("acceptedTotal", "returnedCash")`,
      `"acceptedTotal" IS NULL OR (${ON_A_DELIVERY})`,
    );
    await queryRunner.query(`ALTER TABLE "cod_order" DROP COLUMN IF EXISTS "keptEverything"`);
  }
}
