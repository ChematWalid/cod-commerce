import { describe, expect, it } from 'vitest';
import {
  COD_ORDER_SEARCH_TEXT_BATCH_SQL,
  CodOrderSearchText1796000000003,
} from '../../src/migrations/1796000000003-cod-order-search-text';

/** A runner answering one batch's last id per call, then null, recording each call's parameters. */
function aBatchRunner(lastIds: readonly string[]) {
  const calls: unknown[][] = [];
  const runner = {
    query: (sql: string, parameters: unknown[] = []) => {
      expect(sql).toBe(COD_ORDER_SEARCH_TEXT_BATCH_SQL);
      calls.push(parameters);
      return Promise.resolve([{ last: lastIds[calls.length - 1] ?? null }]);
    },
  };
  return { runner, calls };
}

describe('the order search text backfill (P4.S2 Task 3, D4205)', () => {
  it('walks the orders batch after batch from the last id each answered, until one finds none', async () => {
    // Arrange
    const { runner, calls } = aBatchRunner(['42', '97']);

    // Act
    await CodOrderSearchText1796000000003.backfill(runner);

    // Assert
    expect(calls).toEqual([['0'], ['42'], ['97']]);
  });

  it('commits batch by batch and rewrites only stale rows, so it can run again after the deploy', () => {
    // Arrange, Act
    const migration = new CodOrderSearchText1796000000003();

    // Assert
    expect(migration.transaction).toBe(false);
    expect(COD_ORDER_SEARCH_TEXT_BATCH_SQL).toContain('IS DISTINCT FROM');
  });
});
