import { describe, expect, it } from 'vitest';
import { CollectionReceivedDay1800250000000 } from '../../src/migrations/1800250000000-collection-received-day';
import { FinanceDayIndexes1800250000001 } from '../../src/migrations/1800250000001-finance-day-indexes';
import { statementsOf } from './finance-migration-parity';

describe('the migration of the day a payout was received', () => {
  it('takes the day a payout was typed for those already there, before it asks for one', async () => {
    expect(await statementsOf(new CollectionReceivedDay1800250000000())).toEqual([
      'ALTER TABLE "carrier_collection" ADD "occurredAt" TIMESTAMP WITH TIME ZONE',
      'UPDATE "carrier_collection" SET "occurredAt" = "createdAt"',
      'ALTER TABLE "carrier_collection" ALTER COLUMN "occurredAt" SET NOT NULL',
    ]);
  });

  it('refuses to be reverted once a payout was received on another day than it was typed', async () => {
    const [guard, ...rest] = await statementsOf(new CollectionReceivedDay1800250000000(), 'down');

    expect(guard).toContain('WHERE "occurredAt" <> "createdAt"');
    expect(guard).toContain('RAISE EXCEPTION');
    expect(rest).toEqual(['ALTER TABLE "carrier_collection" DROP COLUMN "occurredAt"']);
  });
});

describe('the indexes finance reads by day and by order with', () => {
  it('are built without blocking the tables, a failed build dropped first', async () => {
    const statements = await statementsOf(new FinanceDayIndexes1800250000001());

    expect(new FinanceDayIndexes1800250000001().transaction).toBe(false);
    expect(statements.filter((_sql, at) => at % 2 === 0)).toEqual([
      'DROP INDEX CONCURRENTLY IF EXISTS "carrier_collection_day"',
      'DROP INDEX CONCURRENTLY IF EXISTS "carrier_charge_entry_day"',
      'DROP INDEX CONCURRENTLY IF EXISTS "finance_due_entry_day"',
      'DROP INDEX CONCURRENTLY IF EXISTS "finance_due_of_order"',
    ]);
    expect(statements.filter((_sql, at) => at % 2 === 1)).toEqual([
      'CREATE INDEX CONCURRENTLY "carrier_collection_day" ON "carrier_collection" ("businessId", "occurredAt")',
      'CREATE INDEX CONCURRENTLY "carrier_charge_entry_day" ON "carrier_charge_entry" ("businessId", "occurredAt")',
      'CREATE INDEX CONCURRENTLY "finance_due_entry_day" ON "finance_due_entry" ("businessId", "occurredAt")',
      'CREATE INDEX CONCURRENTLY "finance_due_of_order" ON "finance_due" ("businessId", "codOrderId")',
    ]);
  });
});
