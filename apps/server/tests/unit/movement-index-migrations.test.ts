import { INVENTORY_MOVEMENT_SCHEMA } from '@cod/plugin-inventory';
import { describe, expect, it } from 'vitest';
import { partitionsWithoutIndexSql } from '../../src/migrations/shared/partitioned-index';
import { MovementReasonIndex1799450000000 } from '../../src/migrations/1799450000000-movement-reason-index';
import { MovementLocationIndex1799810000000 } from '../../src/migrations/1799810000000-movement-location-index';

describe.each([
  ['reason', 'reason_time', new MovementReasonIndex1799450000000()],
  ['locationId', 'location_time', new MovementLocationIndex1799810000000()],
] as const)('the index of the stock history by %s', (column, suffix, migration) => {
  it('is built on each partition without blocking its writes, then attached', async () => {
    const index = `IDX_inventory_movement_${suffix}`;
    const columns = `("businessId", "storeId", "${column}", "recordedAt")`;
    const part = `inventory_movement_p202612_${suffix}`;
    const lookup = partitionsWithoutIndexSql({ table: 'inventory_movement', index });
    const statements: string[] = [];
    const query = (sql: string) => {
      statements.push(sql);
      return Promise.resolve(sql === lookup ? [{ name: 'inventory_movement_p202612' }] : []);
    };

    await migration.up({ query } as never);

    expect(migration.transaction).toBe(false);
    expect(statements).toEqual([
      `DROP INDEX IF EXISTS "${index}"`,
      `CREATE INDEX "${index}" ON ONLY "inventory_movement" ${columns}`,
      lookup,
      `DROP INDEX CONCURRENTLY IF EXISTS "${part}"`,
      `CREATE INDEX CONCURRENTLY "${part}" ON "inventory_movement_p202612" ${columns}`,
      `ALTER INDEX "${index}" ATTACH PARTITION "${part}"`,
    ]);
    expect(INVENTORY_MOVEMENT_SCHEMA.createSql).toContain(`"${index}" ON "inventory_movement" ${columns}`);
  });
});
