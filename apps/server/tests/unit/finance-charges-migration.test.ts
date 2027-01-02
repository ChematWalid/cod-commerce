import { CARRIER_CHARGE_GUARDS_SQL } from '@cod/plugin-finance';
import { beforeAll, describe, expect, it } from 'vitest';
import { CarrierCharges1799300000000 } from '../../src/migrations/1799300000000-carrier-charges';
import { CarrierCollections1799500000002 } from '../../src/migrations/1799500000002-carrier-collections';
import { OwedBackCorrections1799700000002 } from '../../src/migrations/1799700000002-owed-back-corrections';
import { Compensations1799700000003 } from '../../src/migrations/1799700000003-compensations';
import { FinanceDayIndexes1800200000001 } from '../../src/migrations/1800200000001-finance-day-indexes';
import { checksOf, indexesOf, statementsOf, withoutConcurrently } from './finance-migration-parity';

const TABLES = ['carrier_charge_entry', 'finance_settings'];
let statements: readonly string[];
let compensations: readonly string[];

beforeAll(async () => {
  statements = await statementsOf(new CarrierCharges1799300000000());
  compensations = await statementsOf(new Compensations1799700000003());
});

describe('the carrier charges migration', () => {
  it('makes the index and the append-only trigger the plugin exports, and nothing else like them', () => {
    const guards = statements.filter((sql) => /INCLUDE|append_only/.test(sql));

    expect(guards).toEqual([...CARRIER_CHARGE_GUARDS_SQL]);
  });

  it('makes, with those changed or added since, every check of the entities as they write it', async () => {
    const checks = checksOf(TABLES);
    const changed = await statementsOf(new OwedBackCorrections1799700000002());

    expect(checks).toHaveLength(6);
    for (const { table, sql } of checks) {
      const name = sql.slice(0, sql.indexOf(' CHECK'));
      const written = [...statements, ...changed, ...compensations].findLast(
        (statement) => statement.includes(`${name} CHECK`) && statement.includes(`TABLE "${table}"`),
      );
      expect(written).toContain(sql);
    }
  });

  it('ties money taken from the next payout, and its correction, to the entry of the compensation', () => {
    const [tied] = checksOf(TABLES).filter(({ sql }) => sql.includes('CHK_carrier_charge_entry_due_entry'));

    expect(tied?.sql).toContain(`"kind" NOT IN ('compensation-returned', 'compensation-correction')`);
  });

  it('makes, with those the payouts and the compensations add, every named index of the entities, with its condition', async () => {
    const indexes = indexesOf(TABLES);
    const added = await statementsOf(new CarrierCollections1799500000002());
    const byDay = withoutConcurrently(await statementsOf(new FinanceDayIndexes1800200000001()));

    expect(indexes).toHaveLength(8);
    expect([...statements, ...added, ...byDay, ...compensations]).toEqual(expect.arrayContaining([...indexes]));
  });
});
