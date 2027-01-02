import { expect, it } from 'vitest';
import { ProfitRangeIndexes1800700000000 } from '../../src/migrations/1800700000000-profit-range-indexes';
import { statementsOf } from './finance-migration-parity';

const NAMES = ['cod_order_collected_day', 'cod_order_lost_day', 'cod_order_ad', 'return_record_processed_day'];

it('builds each index of a range while orders are still written, and measures what two of them compute', async () => {
  const migration = new ProfitRangeIndexes1800700000000();
  const statements = await statementsOf(migration);

  expect(migration.transaction).toBe(false);
  expect(statements.filter((statement) => statement.startsWith('DROP'))).toEqual(
    NAMES.map((name) => `DROP INDEX CONCURRENTLY IF EXISTS "${name}"`),
  );
  expect(statements.filter((statement) => statement.startsWith('CREATE INDEX CONCURRENTLY'))).toHaveLength(
    NAMES.length,
  );
  expect(statements.at(-1)).toBe('ANALYZE "cod_order"');
  expect(await statementsOf(migration, 'down')).toEqual(NAMES.map((name) => `DROP INDEX "${name}"`));
});
