import type { MigrationInterface, QueryRunner } from 'typeorm';

const SALARY_KEYS = `ARRAY['team.salaries.view', 'team.salaries.edit', 'team.salaries.pay']`;
const REMOVED_KEYS = `ARRAY['finance.records.add', 'finance.records.view', 'finance.records.delete', 'finance.expenses.delete']`;
const NEW_KEYS = `${SALARY_KEYS} || ARRAY['finance.profit.view', 'finance.expenses.correct', 'finance.ad-spend.view',
  'finance.ad-spend.record', 'finance.ad-spend.correct', 'finance.exchange-rates.edit', 'finance.exchange-rates.correct']`;

const withoutKeysSql = (keys: string): string => `
  UPDATE "business_role" SET "permissions" = ARRAY(
    SELECT held.key FROM unnest("permissions") WITH ORDINALITY AS held(key, place)
    WHERE held.key <> ALL (${keys}) ORDER BY held.place)
  WHERE "permissions" && (${keys})`;

export class FinanceAndSalaryPermissions1799900000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "business_role" SET "permissions" = "permissions" || ARRAY(
        SELECT added.key FROM unnest(${SALARY_KEYS}) WITH ORDINALITY AS added(key, place)
        WHERE added.key <> ALL ("permissions") ORDER BY added.place)
      WHERE "builtInKey" IS NULL AND 'team.members.edit' = ANY ("permissions")`);
    await queryRunner.query(withoutKeysSql(REMOVED_KEYS));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(withoutKeysSql(NEW_KEYS));
    await queryRunner.query(`
      DO $$ BEGIN
        RAISE NOTICE 'Which custom roles held finance.records.* or finance.expenses.delete is not known: they stay without them';
      END $$`);
  }
}
