import type { MigrationInterface, QueryRunner } from 'typeorm';
import { refuseToLose } from './shared/refuse-to-lose.ts';

const SALARY_KEYS = `ARRAY['team.salaries.view', 'team.salaries.edit', 'team.salaries.pay']`;
const REMOVED_KEYS = `ARRAY['finance.records.add', 'finance.records.view', 'finance.records.delete', 'finance.expenses.delete']`;
const FINANCE_KEYS = `ARRAY['finance.profit.view', 'finance.expenses.correct', 'finance.ad-spend.view',
  'finance.ad-spend.record', 'finance.ad-spend.correct', 'finance.exchange-rates.edit', 'finance.exchange-rates.correct']`;
const NEW_KEYS = `${SALARY_KEYS} || ${FINANCE_KEYS}`;

const ROLES_WITH_OTHER_KEYS_THAN_THEY_WERE_GIVEN = `"business_role" WHERE "builtInKey" IS NULL AND (
        "permissions" && ${FINANCE_KEYS}
        OR CASE WHEN 'team.members.edit' = ANY ("permissions") THEN NOT "permissions" @> ${SALARY_KEYS}
          ELSE "permissions" && ${SALARY_KEYS} END)`;

const withoutKeysSql = (keys: string): string => `
  UPDATE "business_role" SET "permissions" = ARRAY(
    SELECT held.key FROM unnest("permissions") WITH ORDINALITY AS held(key, place)
    WHERE held.key <> ALL (${keys}) ORDER BY held.place)
  WHERE "permissions" && (${keys})`;

export class FinanceAndSalaryPermissions1799900000011 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "business_role" SET "permissions" = "permissions" || ARRAY(
        SELECT added.key FROM unnest(${SALARY_KEYS}) WITH ORDINALITY AS added(key, place)
        WHERE added.key <> ALL ("permissions") ORDER BY added.place)
      WHERE "builtInKey" IS NULL AND 'team.members.edit' = ANY ("permissions")`);
    await queryRunner.query(withoutKeysSql(REMOVED_KEYS));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await refuseToLose(queryRunner, {
      migration: 'FinanceAndSalaryPermissions1799900000011',
      lost: 'which custom roles were given or refused the keys for profit, costs, ad spend and pay',
      when: [ROLES_WITH_OTHER_KEYS_THAN_THEY_WERE_GIVEN],
    });
    await queryRunner.query(withoutKeysSql(NEW_KEYS));
    await queryRunner.query(`
      DO $$ BEGIN
        RAISE NOTICE 'Which custom roles held finance.records.* or finance.expenses.delete is not known: they stay without them';
      END $$`);
  }
}
