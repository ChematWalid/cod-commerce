import { beforeAll, describe, expect, it } from 'vitest';
import { CarrierCollections1799500000002 } from '../../src/migrations/1799500000002-carrier-collections';
import { checksOf, indexesOf, statementsOf } from './finance-migration-parity';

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

  it('makes every named index of the entities, with its condition', () => {
    const indexes = indexesOf(TABLES);

    expect(indexes).toHaveLength(6);
    expect(statements).toEqual(expect.arrayContaining([...indexes]));
  });

  it('ties the charges of a carrier to the payout and the order they are about, in the same business', () => {
    const tied = statements.filter((sql) => sql.startsWith('ALTER TABLE "carrier_charge_entry"'));

    expect(tied).toEqual([
      expect.stringContaining('("businessId", "collectionId") REFERENCES "carrier_collection"("businessId","id")'),
      expect.stringContaining('("businessId", "coverageId") REFERENCES "carrier_collection_order"("businessId","id")'),
    ]);
  });
});
