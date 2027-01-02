import { beforeAll, describe, expect, it } from 'vitest';
import { CarrierCollections1799500000002 } from '../../src/migrations/1799500000002-carrier-collections';
import { FinanceDayIndexes1800200000001 } from '../../src/migrations/1800200000001-finance-day-indexes';
import { checksOf, indexesOf, statementsOf, withoutConcurrently } from './finance-migration-parity';

const TABLES = ['carrier_collection', 'carrier_collection_difference', 'carrier_collection_order'];
let statements: readonly string[];

beforeAll(async () => {
  statements = await statementsOf(new CarrierCollections1799500000002());
});

describe('the carrier collections migration', () => {
  it('makes every check of the entities as they write it', () => {
    const checks = checksOf(TABLES);

    expect(checks).toHaveLength(11);
    for (const { table, sql } of checks) {
      expect(statements.find((statement) => statement.startsWith(`CREATE TABLE "${table}" `))).toContain(sql);
    }
  });

  it('makes, with the one for reading by day, every named index of the entities, with its condition', async () => {
    const indexes = indexesOf(TABLES);
    const added = withoutConcurrently(await statementsOf(new FinanceDayIndexes1800200000001()));

    expect(indexes).toHaveLength(7);
    expect([...statements, ...added]).toEqual(expect.arrayContaining([...indexes]));
  });

  it('is not taken back once a payout was recorded, before it drops anything', async () => {
    const migration = new CarrierCollections1799500000002();
    const [first] = await statementsOf({
      up: (runner) => migration.down(runner),
      down: (runner) => migration.up(runner),
    });

    expect(first).toMatch(/IF EXISTS \(SELECT 1 FROM "carrier_collection"\) THEN\s+RAISE EXCEPTION/);
  });

  it('ties the charges of a carrier to the payout and the order they are about, in the same business', () => {
    const tied = statements.filter((sql) => sql.startsWith('ALTER TABLE "carrier_charge_entry"'));

    expect(tied).toEqual([
      expect.stringContaining('("businessId", "collectionId") REFERENCES "carrier_collection"("businessId","id")'),
      expect.stringContaining('("businessId", "coverageId") REFERENCES "carrier_collection_order"("businessId","id")'),
    ]);
  });
});
