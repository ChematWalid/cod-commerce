import { CARRIER_CHARGE_GUARDS_SQL } from '@cod/plugin-finance';
import { beforeAll, describe, expect, it } from 'vitest';
import { CarrierCharges1799300000000 } from '../../src/migrations/1799300000000-carrier-charges';
import { CarrierCollections1799500000002 } from '../../src/migrations/1799500000002-carrier-collections';
import { checksOf, indexesOf, statementsOf } from './finance-migration-parity';

const TABLES = ['carrier_charge_entry', 'finance_settings'];
let statements: readonly string[];

beforeAll(async () => {
  statements = await statementsOf(new CarrierCharges1799300000000());
});

describe('the carrier charges migration', () => {
  it('makes the index and the append-only trigger the plugin exports, and nothing else like them', () => {
    const guards = statements.filter((sql) => /INCLUDE|append_only/.test(sql));

    expect(guards).toEqual([...CARRIER_CHARGE_GUARDS_SQL]);
  });

  it('makes every check of the entities as they write it', () => {
    const checks = checksOf(TABLES);

    expect(checks).toHaveLength(5);
    for (const { table, sql } of checks) {
      expect(statements.find((statement) => statement.startsWith(`CREATE TABLE "${table}"`))).toContain(sql);
    }
  });

  it('makes, with the one the payouts add, every named index of the entities, with its condition', async () => {
    const indexes = indexesOf(TABLES);
    const added = await statementsOf(new CarrierCollections1799500000002());

    expect(indexes).toHaveLength(6);
    expect([...statements, ...added]).toEqual(expect.arrayContaining([...indexes]));
  });
});
