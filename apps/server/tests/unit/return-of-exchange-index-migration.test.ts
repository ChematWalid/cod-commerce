import { describe, expect, it } from 'vitest';
import { ReturnOfExchangeIndex1800300000003 } from '../../src/migrations/1800300000003-return-of-exchange-index';
import { statementsOf } from './finance-migration-parity';

describe('the index profit finds the return of an exchange with', () => {
  it('is built without blocking the table, a failed build dropped first', async () => {
    const migration = new ReturnOfExchangeIndex1800300000003();

    expect(migration.transaction).toBe(false);
    expect(await statementsOf(migration)).toEqual([
      'DROP INDEX CONCURRENTLY IF EXISTS "return_record_of_exchange"',
      'CREATE INDEX CONCURRENTLY "return_record_of_exchange" ON "return_record" ("businessId", "exchangeOrderId")',
    ]);
    expect(await statementsOf(migration, 'down')).toEqual(['DROP INDEX "return_record_of_exchange"']);
  });
});
