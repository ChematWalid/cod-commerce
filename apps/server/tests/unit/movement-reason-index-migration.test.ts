import { INVENTORY_MOVEMENT_SCHEMA } from '@cod/plugin-inventory';
import { describe, expect, it } from 'vitest';
import {
  MovementReasonIndex1799450000000,
  PARTITIONS_WITHOUT_INDEX_SQL,
} from '../../src/migrations/1799450000000-movement-reason-index';

const COLUMNS = '("businessId", "storeId", "reason", "recordedAt")';

describe('the index of the stock history by reason', () => {
  it('is built on each partition without blocking its writes, then attached', async () => {
    const statements: string[] = [];
    const query = (sql: string) => {
      statements.push(sql);
      return Promise.resolve(sql === PARTITIONS_WITHOUT_INDEX_SQL ? [{ name: 'inventory_movement_p202612' }] : []);
    };

    await new MovementReasonIndex1799450000000().up({ query } as never);

    expect(new MovementReasonIndex1799450000000().transaction).toBe(false);
    expect(statements).toEqual([
      'DROP INDEX IF EXISTS "IDX_inventory_movement_reason_time"',
      `CREATE INDEX "IDX_inventory_movement_reason_time" ON ONLY "inventory_movement" ${COLUMNS}`,
      PARTITIONS_WITHOUT_INDEX_SQL,
      'DROP INDEX CONCURRENTLY IF EXISTS "inventory_movement_p202612_reason_time"',
      `CREATE INDEX CONCURRENTLY "inventory_movement_p202612_reason_time" ON "inventory_movement_p202612" ${COLUMNS}`,
      'ALTER INDEX "IDX_inventory_movement_reason_time" ATTACH PARTITION "inventory_movement_p202612_reason_time"',
    ]);
    expect(INVENTORY_MOVEMENT_SCHEMA.createSql).toContain(
      `"IDX_inventory_movement_reason_time" ON "inventory_movement" ${COLUMNS}`,
    );
  });
});
