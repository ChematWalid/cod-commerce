import { COST_GUARDS_SQL } from '@cod/plugin-finance';
import { beforeAll, describe, expect, it } from 'vitest';
import { FinanceCosts1799900000012 } from '../../src/migrations/1799900000012-finance-costs';
import { checksOf, indexesOf, statementsOf } from './finance-migration-parity';

const TABLES = ['expense', 'expense_amount', 'expense_change', 'expense_entry', 'ad_spend', 'exchange_rate'];
let statements: readonly string[];
let undoing: readonly string[];

beforeAll(async () => {
  const migration = new FinanceCosts1799900000012();
  statements = await statementsOf(migration);
  undoing = await statementsOf({
    up: (runner) => migration.down(runner),
    down: (runner) => migration.up(runner),
  });
});

describe('the finance costs migration', () => {
  it('makes every check of the entities as they write it', () => {
    const checks = checksOf(TABLES);

    expect(checks).toHaveLength(21);
    for (const { table, sql } of checks) {
      expect(statements.find((made) => made.startsWith(`CREATE TABLE "${table}"`) && made.includes(sql))).toBeDefined();
    }
  });

  it('makes every named index of the entities, with its condition', () => {
    const indexes = indexesOf(TABLES);

    expect(indexes).toHaveLength(15);
    expect(statements).toEqual(expect.arrayContaining([...indexes]));
  });

  it('makes the append-only triggers the plugin exports', () => {
    expect(statements.filter((sql) => sql.includes('append_only'))).toEqual([...COST_GUARDS_SQL]);
  });

  it('ties a correction to a row of the same business and day, and ad spend to its currency too', () => {
    expect(statements.filter((sql) => sql.includes('FOREIGN KEY'))).toEqual([
      expect.stringContaining('("businessId", "expenseId") REFERENCES "expense"("businessId","id")'),
      expect.stringContaining('("businessId", "expenseId") REFERENCES "expense"("businessId","id")'),
      expect.stringContaining('("businessId", "expenseId") REFERENCES "expense"("businessId","id")'),
      expect.stringContaining(
        '("businessId", "aboutEntryId", "dueOn") REFERENCES "expense_entry"("businessId","id","dueOn")',
      ),
      expect.stringContaining(
        '("businessId", "aboutId", "spentOn", "currency") REFERENCES "ad_spend"("businessId","id","spentOn","currency")',
      ),
    ]);
  });

  it('is taken back whole, unless something was recorded', () => {
    const dropped = undoing.flatMap((sql) => /^DROP TABLE "(\w+)"/.exec(sql)?.[1] ?? []);

    expect(undoing[0]).toMatch(/IF EXISTS \(SELECT 1 FROM "expense"\)[\s\S]+RAISE EXCEPTION/);
    expect([...dropped].sort()).toEqual([...TABLES].sort());
    expect(undoing.filter((sql) => sql.startsWith('DROP FUNCTION'))).toHaveLength(COST_GUARDS_SQL.length / 2);
    expect(undoing.at(-1)).toContain('DROP COLUMN "hasNoFixedCosts"');
  });
});
