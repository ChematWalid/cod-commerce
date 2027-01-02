import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FINANCE_DEFAULTS } from '@cod/shared';
import type { MigrationInterface } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { Inventory1799100000000 } from '../../src/migrations/1799100000000-inventory';
import { FinanceWallets1799200000000 } from '../../src/migrations/1799200000000-finance-wallets';
import { CarrierCharges1799300000000 } from '../../src/migrations/1799300000000-carrier-charges';
import { ParcelEndCorrections1799350000000 } from '../../src/migrations/1799350000000-parcel-end-corrections';
import { StockLocations1799600000000 } from '../../src/migrations/1799600000000-stock-locations';
import { GoodsPlaces1799610000000 } from '../../src/migrations/1799610000000-goods-places';
import { FinanceDues1799700000001 } from '../../src/migrations/1799700000001-finance-dues';
import { MissingSettlements1799800000000 } from '../../src/migrations/1799800000000-missing-settlements';
import { ReturnedWithoutCash1799900000000 } from '../../src/migrations/1799900000000-returned-without-cash';
import { KeptEverything1799900000010 } from '../../src/migrations/1799900000010-kept-everything';
import { Packaging1800000000000 } from '../../src/migrations/1800000000000-packaging';
import { FinanceCosts1800300000000 } from '../../src/migrations/1800300000000-finance-costs';
import { OrderCostsFilled1800300000001 } from '../../src/migrations/1800300000001-order-costs-filled';
import { statementsOf } from './finance-migration-parity';

const MIGRATIONS = join(__dirname, '../../src/migrations');
const FIRST_OF_P6 = '1799100000000';
const LOSES_DATA = /DROP TABLE|DROP COLUMN|DELETE FROM/;

const REFUSING: readonly (readonly [MigrationInterface, readonly string[]])[] = [
  [new Inventory1799100000000(), ['"inventory_movement"', '"inventory_item"', '"goods_out"', '"goods_move"']],
  [new FinanceWallets1799200000000(), ['"wallet_transaction"', '"wallet" WHERE NOT "isDefault" OR "name" IS NOT NULL']],
  [
    new CarrierCharges1799300000000(),
    ['"carrier_charge_entry"', `"finance_settings" WHERE "returnFee" <> ${String(FINANCE_DEFAULTS.returnFee)}`],
  ],
  [
    new ParcelEndCorrections1799350000000(),
    [
      '"parcel_end_correction"',
      '"order_settings" WHERE "carrierSilenceDays" IS NOT NULL',
      '"parcel" WHERE num_nonnulls("checksStoppedAt", "reopenedAt", "lastReportedAt") > 0',
    ],
  ],
  [new StockLocations1799600000000(), ['"inventory_elsewhere"', '"inventory_location" location WHERE NOT EXISTS']],
  [
    new GoodsPlaces1799610000000(),
    [
      '"movement_place"',
      '"parcel_origin"',
      '"inventory_movement" WHERE num_nonnulls("locationId", "closedLocationId") > 0',
    ],
  ],
  [new FinanceDues1799700000001(), ['"finance_due"']],
  [new MissingSettlements1799800000000(), ['"missing_settlement"']],
  [new ReturnedWithoutCash1799900000000(), ['"cod_order" WHERE "returnedCash" = 0']],
  [new KeptEverything1799900000010(), ['"cod_order" WHERE "keptEverything"']],
  [new Packaging1800000000000(), ['"packaging"', '"inventory_movement" WHERE "packagingId" IS NOT NULL']],
  [
    new FinanceCosts1800300000000(),
    ['"expense"', '"expense_entry"', '"ad_spend"', '"exchange_rate"', '"finance_settings" WHERE "hasNoFixedCosts"'],
  ],
  [new OrderCostsFilled1800300000001(), ['"goods_move" WHERE "costFilledAt" IS NOT NULL']],
];

const LOSING_WITHOUT_THE_SHARED_REFUSAL = [
  '1799150000000-parcel-end.ts',
  '1799325000000-lost-parcels.ts',
  '1799400000000-lost-goods.ts',
  '1799450000000-accepted-amounts.ts',
  '1799460000000-already-paid.ts',
  '1799500000000-pack-options.ts',
  '1799500000001-order-item-component.ts',
  '1799500000002-carrier-collections.ts',
  '1799500000004-return-item-component.ts',
  '1799550000000-parcel-never-sent.ts',
  '1799620000000-stock-transfers.ts',
  '1799630000000-told-moves.ts',
  '1799640000000-return-places.ts',
  '1799650000000-lost-places.ts',
  '1799660000000-counts-per-location.ts',
  '1799700000000-partly-accepted.ts',
  '1799700000002-acceptance-columns.ts',
  '1799810000000-found-parcel-order.ts',
  '1800000000001-packaging-uses.ts',
  '1800100000000-units-found-after-count.ts',
  '1800200000000-never-sent-after-count.ts',
  '1800250000000-collection-received-day.ts',
  '1800300000002-parcel-end-recorded.ts',
  '1800400000000-counted-shipments.ts',
  '1800500000000-stock-entry-corrections.ts',
];

describe('a down migration that would lose recorded data', () => {
  it.each(REFUSING.map(([migration, recorded]) => ({ name: migration.constructor.name, migration, recorded })))(
    '$name refuses in its first statement, naming itself and what would be lost',
    async ({ name, migration, recorded }) => {
      const [first, ...changes] = await statementsOf(migration, 'down');

      expect(first).toMatch(
        new RegExp(
          `^DO \\$\\$ BEGIN\\s+IF EXISTS .+ THEN\\s+RAISE EXCEPTION 'Cannot revert ${name}: [^'%]+ would be lost'`,
          's',
        ),
      );
      for (const rows of recorded) expect(first).toContain(`EXISTS (SELECT 1 FROM ${rows}`);
      expect(first?.match(/(?<!NOT )EXISTS \(SELECT 1 FROM/g)).toHaveLength(recorded.length);
      expect(changes.length).toBeGreaterThan(0);
      expect(changes.filter((sql) => /^(UPDATE|DELETE)/.test(sql))).toEqual([]);
    },
  );

  it('uses the shared refusal, unless it is one of those listed here', () => {
    const unguarded = readdirSync(MIGRATIONS)
      .filter((file) => file.endsWith('.ts') && file >= FIRST_OF_P6)
      .filter((file) => {
        const source = readFileSync(join(MIGRATIONS, file), 'utf8');
        const down = source.slice(source.indexOf('async down('));
        return LOSES_DATA.test(down) && !down.includes('await refuseToLose(');
      });

    expect(unguarded).toEqual(LOSING_WITHOUT_THE_SHARED_REFUSAL);
  });
});
