import { INVENTORY_MOVEMENT_SCHEMA } from '@cod/plugin-inventory';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { StockEntryCorrections1800500000000 } from '../../src/migrations/1800500000000-stock-entry-corrections';
import { StockEntryCorrectionsChecked1800500000001 } from '../../src/migrations/1800500000001-stock-entry-corrections-checked';
import { partitionsWithoutIndexSql } from '../../src/migrations/shared/partitioned-index';

const TABLE = 'inventory_movement';
const INDEX = 'IDX_inventory_movement_corrects';
const PARTITION = 'inventory_movement_p202701';
const COLUMNS = '("businessId", "storeId", "correctsMovementId") WHERE "correctsMovementId" IS NOT NULL';
const LOOKUP = partitionsWithoutIndexSql({ table: TABLE, index: INDEX });

const onOneLine = (sql: string): string => sql.replaceAll(/\s+/g, ' ').replaceAll('( ', '(').replaceAll(' )', ')');
const CREATED = onOneLine(INVENTORY_MOVEMENT_SCHEMA.createSql);

function runnerThatListens() {
  const statements: string[] = [];
  const query = (sql: string) => {
    statements.push(sql);
    return Promise.resolve(sql === LOOKUP ? [{ name: PARTITION }] : []);
  };
  return { statements, runner: { query } as unknown as QueryRunner };
}

describe('the migrations of corrected stock entries', () => {
  it('add the columns and the checks the journal is created with, without reading the old rows', async () => {
    const { statements, runner } = runnerThatListens();

    await new StockEntryCorrections1800500000000().up(runner);

    const [columns, ...checks] = statements;
    for (const column of ['"shelfCounts" integer', '"correctsMovementId" bigint', '"correctedUnits" integer']) {
      expect(columns).toContain(`ADD ${column}`);
      expect(CREATED).toContain(`${column},`);
    }
    const added = checks.map((check) => /ADD (CONSTRAINT .*) NOT VALID$/.exec(check)?.[1]);
    expect(added).toHaveLength(2);
    for (const check of added) expect(CREATED).toContain(check);
  });

  it('ask the old rows and build the index on each partition without blocking writes', async () => {
    const { statements, runner } = runnerThatListens();
    const migration = new StockEntryCorrectionsChecked1800500000001();

    await migration.up(runner);

    expect(migration.transaction).toBe(false);
    expect(statements).toEqual([
      `ALTER TABLE "${TABLE}" VALIDATE CONSTRAINT "CHK_inventory_movement_reason"`,
      `ALTER TABLE "${TABLE}" VALIDATE CONSTRAINT "CHK_inventory_movement_corrects"`,
      `DROP INDEX IF EXISTS "${INDEX}"`,
      `CREATE INDEX "${INDEX}" ON ONLY "${TABLE}" ${COLUMNS}`,
      LOOKUP,
      `DROP INDEX CONCURRENTLY IF EXISTS "${PARTITION}_corrects"`,
      `CREATE INDEX CONCURRENTLY "${PARTITION}_corrects" ON "${PARTITION}" ${COLUMNS}`,
      `ALTER INDEX "${INDEX}" ATTACH PARTITION "${PARTITION}_corrects"`,
    ]);
    expect(CREATED).toContain(`CREATE INDEX "${INDEX}" ON "${TABLE}" ${COLUMNS}`);
  });

  it('go back to the reasons and columns there were before', async () => {
    const { statements, runner } = runnerThatListens();

    await new StockEntryCorrectionsChecked1800500000001().down(runner);
    await new StockEntryCorrections1800500000000().down(runner);

    expect(statements).toEqual([
      `DROP INDEX "${INDEX}"`,
      `ALTER TABLE "${TABLE}" DROP CONSTRAINT "CHK_inventory_movement_corrects"`,
      expect.stringMatching(/'found_after_count', 'never_sent_after_count'\)\) NOT VALID$/),
      expect.stringMatching(
        /DROP COLUMN "correctedUnits".*DROP COLUMN "correctsMovementId".*DROP COLUMN "shelfCounts"/,
      ),
    ]);
    expect(statements[2]).not.toContain('entry_corrected');
  });
});
