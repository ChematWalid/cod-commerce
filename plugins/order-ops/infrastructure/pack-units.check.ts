import { quietly } from '@cod/shared';
import { type Gauge, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  CONSISTENCY_DRIFT_LOG_MAX,
  CONSISTENCY_METER_NAME,
  PACK_UNITS_CHECK_STORES,
  PACK_UNITS_MISMATCH_METRIC,
} from '../domain/constants';
import type { PackUnitsMismatch, PackUnitsReader } from './pack-units.reader';

const LOG_CONTEXT = 'OrderConsistencyCheck';
let gauge: Gauge | undefined;

const logged = ({ businessId, storeId, codOrderId }: PackUnitsMismatch): void => {
  const facts = { businessId, storeId, codOrderId };
  Logger.error(JSON.stringify({ event: 'order_ops.pack_units.mismatch', ...facts }), LOG_CONTEXT);
};

const recordMismatches = (orders: number): void => {
  quietly(() => {
    gauge ??= metrics.getMeter(CONSISTENCY_METER_NAME).createGauge(PACK_UNITS_MISMATCH_METRIC, {
      description: 'Open orders whose stock lines differ from the products recorded in their packs',
    });
    gauge.record(orders);
  });
};

export async function checkPackUnits(
  reader: Pick<PackUnitsReader, 'storesAfter' | 'mismatchesIn'>,
  storesPerPage = PACK_UNITS_CHECK_STORES,
): Promise<{ packUnitsMismatched: number }> {
  let mismatched = 0;
  let storeIds = await reader.storesAfter('0', storesPerPage);
  for (let last = storeIds.at(-1); last !== undefined; last = storeIds.at(-1)) {
    const found = await reader.mismatchesIn(storeIds);
    found.slice(0, Math.max(0, CONSISTENCY_DRIFT_LOG_MAX - mismatched)).forEach(logged);
    mismatched += found.length;
    storeIds = await reader.storesAfter(last, storesPerPage);
  }
  recordMismatches(mismatched);
  return { packUnitsMismatched: mismatched };
}
