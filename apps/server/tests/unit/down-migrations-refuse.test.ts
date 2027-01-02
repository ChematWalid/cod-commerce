import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { FINANCE_DEFAULTS } from '@cod/shared';
import type { MigrationInterface } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { Inventory1799100000000 } from '../../src/migrations/1799100000000-inventory';
import { ParcelEnd1799150000000 } from '../../src/migrations/1799150000000-parcel-end';
import { FinanceWallets1799200000000 } from '../../src/migrations/1799200000000-finance-wallets';
import { CarrierCharges1799300000000 } from '../../src/migrations/1799300000000-carrier-charges';
import { LostParcels1799325000000 } from '../../src/migrations/1799325000000-lost-parcels';
import { ParcelEndCorrections1799350000000 } from '../../src/migrations/1799350000000-parcel-end-corrections';
import { LostGoods1799400000000 } from '../../src/migrations/1799400000000-lost-goods';
import { AcceptedAmounts1799450000000 } from '../../src/migrations/1799450000000-accepted-amounts';
import { AlreadyPaid1799460000000 } from '../../src/migrations/1799460000000-already-paid';
import { PackOptions1799500000000 } from '../../src/migrations/1799500000000-pack-options';
import { OrderItemComponent1799500000001 } from '../../src/migrations/1799500000001-order-item-component';
import { CarrierCollections1799500000002 } from '../../src/migrations/1799500000002-carrier-collections';
import { ReturnItemComponent1799500000004 } from '../../src/migrations/1799500000004-return-item-component';
import { OrderItemsPermission1799500000003 } from '../../src/migrations/1799500000003-order-items-permission';
import { ParcelNeverSent1799550000000 } from '../../src/migrations/1799550000000-parcel-never-sent';
import { StockLocations1799600000000 } from '../../src/migrations/1799600000000-stock-locations';
import { GoodsPlaces1799610000000 } from '../../src/migrations/1799610000000-goods-places';
import { StockTransfers1799620000000 } from '../../src/migrations/1799620000000-stock-transfers';
import { ReturnPlaces1799640000000 } from '../../src/migrations/1799640000000-return-places';
import { LostPlaces1799650000000 } from '../../src/migrations/1799650000000-lost-places';
import { CountsPerLocation1799660000000 } from '../../src/migrations/1799660000000-counts-per-location';
import { PartlyAccepted1799700000000 } from '../../src/migrations/1799700000000-partly-accepted';
import { FinanceDues1799700000001 } from '../../src/migrations/1799700000001-finance-dues';
import { AcceptanceColumns1799700000002 } from '../../src/migrations/1799700000002-acceptance-columns';
import { MissingSettlements1799800000000 } from '../../src/migrations/1799800000000-missing-settlements';
import { FoundParcelOrder1799810000000 } from '../../src/migrations/1799810000000-found-parcel-order';
import { ReturnedWithoutCash1799900000000 } from '../../src/migrations/1799900000000-returned-without-cash';
import { KeptEverything1799900000010 } from '../../src/migrations/1799900000010-kept-everything';
import { FinanceAndSalaryPermissions1799900000011 } from '../../src/migrations/1799900000011-finance-and-salary-permissions';
import { Packaging1800000000000 } from '../../src/migrations/1800000000000-packaging';
import { PackagingUses1800000000001 } from '../../src/migrations/1800000000001-packaging-uses';
import { UnitsFoundAfterCount1800100000000 } from '../../src/migrations/1800100000000-units-found-after-count';
import { NeverSentAfterCount1800200000000 } from '../../src/migrations/1800200000000-never-sent-after-count';
import { CollectionReceivedDay1800250000000 } from '../../src/migrations/1800250000000-collection-received-day';
import { FinanceCosts1800300000000 } from '../../src/migrations/1800300000000-finance-costs';
import { OrderCostsFilled1800300000001 } from '../../src/migrations/1800300000001-order-costs-filled';
import { ParcelEndRecorded1800300000002 } from '../../src/migrations/1800300000002-parcel-end-recorded';
import { CountedShipments1800400000000 } from '../../src/migrations/1800400000000-counted-shipments';
import { StockEntryCorrections1800500000000 } from '../../src/migrations/1800500000000-stock-entry-corrections';
import { MissingPricesFilled1800800000000 } from '../../src/migrations/1800800000000-missing-prices-filled';
import { ParcelHandled1800900000000 } from '../../src/migrations/1800900000000-parcel-handled';
import { CountDates1800900000002 } from '../../src/migrations/1800900000002-count-dates';
import { MovedToOption1801000000000 } from '../../src/migrations/1801000000000-moved-to-option';
import { OrderLineNames1801000000002 } from '../../src/migrations/1801000000002-order-line-names';
import { SalaryMonth1801400000000 } from '../../src/migrations/1801400000000-salary-month';
import { SpamUnmarkPermission1801400000002 } from '../../src/migrations/1801400000002-spam-unmark-permission';
import { statementsOf } from './finance-migration-parity';

const MIGRATIONS = join(__dirname, '../../src/migrations');
const FIRST_OF_P6 = '1799100000000';
const LOSES_DATA = /DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE|UPDATE "/;
const REFUSES = 'Cannot revert';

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
  [new ParcelEnd1799150000000(), ['"parcel_end"']],
  [
    new LostParcels1799325000000(),
    ['"parcel_end" WHERE "reason" IS NOT NULL', '"cod_order" WHERE "lostAt" IS NOT NULL'],
  ],
  [
    new LostGoods1799400000000(),
    [
      '"inventory_item" WHERE greatest("shelfCounts", "damagedCounts", "mendedSinceCount") > 0',
      '"goods_out" WHERE "lostEndId" IS NOT NULL OR "journalledLostFromShelf" > 0',
      '"goods_back" WHERE "reversedAt" IS NOT NULL',
      '"inventory_movement" WHERE "endId" IS NOT NULL',
    ],
  ],
  [
    new AcceptedAmounts1799450000000(),
    [
      '"cod_order" WHERE num_nonnulls("acceptedTotal", "returnedCash") > 0',
      '"cod_order_item" WHERE "acceptedQuantity" IS NOT NULL',
      '"return_record_item" WHERE "refusedQuantity" > 0',
    ],
  ],
  [new AlreadyPaid1799460000000(), ['"inventory_movement" WHERE "isAlreadyPaid"']],
  [new PackOptions1799500000000(), ['"catalog_pack_option"']],
  [
    new OrderItemComponent1799500000001(),
    ['"cod_order_item_component"', '"order_line" WHERE "customFieldsIspackcontent"'],
  ],
  [new CarrierCollections1799500000002(), ['"carrier_collection"']],
  [new ParcelNeverSent1799550000000(), ['"parcel" WHERE "neverSentAt" IS NOT NULL']],
  [new StockTransfers1799620000000(), ['"inventory_movement" WHERE "transferId" IS NOT NULL']],
  [new ReturnPlaces1799640000000(), ['"goods_back_place"']],
  [new LostPlaces1799650000000(), ['"goods_lost_place" place WHERE NOT EXISTS']],
  [new CountsPerLocation1799660000000(), ['"shelf_count" counted', '"goods_lost_place" place']],
  [new PartlyAccepted1799700000000(), ['"cod_order" WHERE "acceptanceId" IS NOT NULL']],
  [new AcceptanceColumns1799700000002(), ['"return_record_line" WHERE "isPaidFirst"']],
  [
    new FoundParcelOrder1799810000000(),
    [
      '"cod_order" WHERE "foundParcelOfOrderId" IS NOT NULL',
      '"parcel" WHERE num_nonnulls("ownOrderId", "sentOrder") > 0',
    ],
  ],
  [new PackagingUses1800000000001(), ['"packaging_use"']],
  [new UnitsFoundAfterCount1800100000000(), ['"parcel_origin" WHERE "outs" IS NOT NULL']],
  [new NeverSentAfterCount1800200000000(), ['"inventory_item" WHERE "restartedAt" > 0']],
  [new CollectionReceivedDay1800250000000(), ['"carrier_collection" WHERE "occurredAt" <> "createdAt"']],
  [new CountedShipments1800400000000(), ['"inventory_movement" WHERE "countedShipments" IS NOT NULL']],
  [
    new StockEntryCorrections1800500000000(),
    [`"inventory_movement" WHERE "reason" = 'entry_corrected' OR "shelfCounts" IS NOT NULL`],
  ],
  [
    new MissingPricesFilled1800800000000(),
    ['inventory_movement', 'packaging_use', 'goods_out'].map((table) => `"${table}" WHERE "costFilledAt" IS NOT NULL`),
  ],
  [new ParcelHandled1800900000000(), ['"parcel" WHERE "handledAt" IS NOT NULL']],
  [
    new CountDates1800900000002(),
    ['"inventory_item" WHERE "lastWholeCount" > 0', '"shelf_count" WHERE "lastCount" > 0'],
  ],
  [new MovedToOption1801000000000(), [`"inventory_movement" WHERE "reason" = 'moved_to_option'`]],
  [
    new OrderLineNames1801000000002(),
    ['cod_order_item', 'cod_order_item_component'].map((table) => `"${table}" WHERE "variantName" IS NOT NULL`),
  ],
  [
    new SalaryMonth1801400000000(),
    [`"salary_payment" WHERE "month" <> to_char("paidAt" AT TIME ZONE 'Africa/Algiers', 'YYYY-MM')`],
  ],
  [new ReturnItemComponent1799500000004(), ['"return_record_item" WHERE "componentId" IS NOT NULL']],
  [
    new OrderItemsPermission1799500000003(),
    [
      `"business_role" WHERE "builtInKey" IS NULL\n        AND ('orders.edit' = ANY("permissions")) <> ('orders.items.edit' = ANY`,
    ],
  ],
  [
    new SpamUnmarkPermission1801400000002(),
    [
      `"business_role" WHERE "builtInKey" IS NULL\n        AND ('orders.edit' = ANY("permissions")) <> ('orders.spam.unmark' = ANY`,
    ],
  ],
  [new FinanceAndSalaryPermissions1799900000011(), ['"business_role" WHERE "builtInKey" IS NULL AND (']],
  [new ParcelEndRecorded1800300000002(), ['"parcel_end" ended']],
];

const LOSES_NOTHING_RECORDED: Readonly<Record<string, string>> = {
  ToldMoves1799630000000: 'the way back writes the net of the told moves into goods_out, where it was before',
  PackStockSettingCleared1799700000001: 'the way back only fills in what packs have no value for',
};

async function downsOfP6(): Promise<readonly { readonly name: string; readonly statements: readonly string[] }[]> {
  const files = readdirSync(MIGRATIONS).filter((file) => file.endsWith('.ts') && file >= FIRST_OF_P6);
  const downs = [];
  for (const file of files) {
    const exported = (await import(join(MIGRATIONS, file))) as Record<string, new () => MigrationInterface>;
    for (const [name, Migration] of Object.entries(exported)) {
      downs.push({ name, statements: await statementsOf(new Migration(), 'down') });
    }
  }
  return downs;
}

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
      expect(changes.filter((sql) => /DELETE FROM|SET .*= (NULL|false)/.test(sql))).toEqual([]);
    },
  );

  it('is listed above with what it refuses for, or with the reason why it loses nothing', async () => {
    const downs = await downsOfP6();
    const names = downs
      .filter(({ statements }) => statements.some((sql) => LOSES_DATA.test(sql) || sql.includes(REFUSES)))
      .map(({ name }) => name);

    const listed = [
      ...REFUSING.map(([migration]) => migration.constructor.name),
      ...Object.keys(LOSES_NOTHING_RECORDED),
    ];
    expect([...names].sort()).toEqual(listed.sort());
  });
});
