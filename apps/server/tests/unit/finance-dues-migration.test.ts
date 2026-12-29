import { FINANCE_DUE_GUARDS_SQL } from '@cod/plugin-finance';
import { beforeAll, describe, expect, it } from 'vitest';
import { FinanceDues1799700000001 } from '../../src/migrations/1799700000001-finance-dues';
import { checksOf, indexesOf, statementsOf } from './finance-migration-parity';

const TABLES = ['finance_due', 'finance_due_entry'];
let statements: readonly string[];

beforeAll(async () => {
  statements = await statementsOf(new FinanceDues1799700000001());
});

describe('the finance dues migration', () => {
  it('makes every check of the entities as they write it', () => {
    const checks = checksOf(TABLES);

    expect(checks).toHaveLength(13);
    for (const { table, sql } of checks) {
      expect(statements.find((statement) => statement.startsWith(`CREATE TABLE "${table}" `))).toContain(sql);
    }
  });

  it('makes every named index of the entities, with its condition', () => {
    const indexes = indexesOf(TABLES);

    expect(indexes).toHaveLength(9);
    expect(statements).toEqual(expect.arrayContaining([...indexes]));
  });

  it('makes the append-only trigger the plugin exports', () => {
    expect(statements.filter((sql) => sql.includes('append_only'))).toEqual([...FINANCE_DUE_GUARDS_SQL]);
  });

  it('ties a correction to an entry of the same refund, and a charge to its entry, in the same business', () => {
    const tied = statements.filter((sql) => sql.startsWith('ALTER TABLE'));

    expect(tied).toEqual([
      expect.stringContaining('("businessId", "dueId") REFERENCES "finance_due"("businessId","id")'),
      expect.stringContaining(
        '("businessId", "dueId", "correctsId") REFERENCES "finance_due_entry"("businessId","dueId","id")',
      ),
      expect.stringContaining('("businessId", "dueEntryId") REFERENCES "finance_due_entry"("businessId","id")'),
    ]);
  });

  it('is not taken back once a refund was opened, before it drops anything', async () => {
    const migration = new FinanceDues1799700000001();
    const [first] = await statementsOf({
      up: (runner) => migration.down(runner),
      down: (runner) => migration.up(runner),
    });

    expect(first).toMatch(/IF EXISTS \(SELECT 1 FROM "finance_due"\) THEN\s+RAISE EXCEPTION/);
  });
});
