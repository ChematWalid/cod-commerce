import { describeFailure, quietly } from '@cod/shared';
import { type Gauge, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  CONSISTENCY_DRIFT_LOG_MAX,
  CONSISTENCY_METER_NAME,
  PACK_UNITS_CHECK_STORES,
  NIGHTLY_CHECK_FAILURE_MAX_LENGTH,
  PACK_UNITS_FAILURES_NAMED,
  PACK_UNITS_MISMATCH_METRIC,
} from '../domain/constants';
import { PackUnitsCheckIncompleteError } from '../domain/errors';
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

const loggedUnread = (storeId: string, error: unknown): void => {
  const failure = describeFailure(error, NIGHTLY_CHECK_FAILURE_MAX_LENGTH);
  Logger.error(JSON.stringify({ event: 'order_ops.pack_units.check_failed', storeId, failure }), LOG_CONTEXT);
};

type MismatchReader = Pick<PackUnitsReader, 'storesAfter' | 'mismatchesIn'>;

class PackUnitsRun {
  private mismatched = 0;
  private unread = 0;

  constructor(private readonly reader: MismatchReader) {}

  async check(storeIds: readonly string[]): Promise<void> {
    try {
      this.tell(await this.reader.mismatchesIn(storeIds));
    } catch (error: unknown) {
      const [storeId, ...others] = storeIds;
      if (storeId !== undefined && others.length === 0) this.tellUnread(storeId, error);
      else for (const one of storeIds) await this.check([one]);
    }
  }

  finish(): number {
    if (this.unread > 0) throw new PackUnitsCheckIncompleteError(this.unread);
    recordMismatches(this.mismatched);
    return this.mismatched;
  }

  private tell(found: readonly PackUnitsMismatch[]): void {
    found.slice(0, Math.max(0, CONSISTENCY_DRIFT_LOG_MAX - this.mismatched)).forEach(logged);
    this.mismatched += found.length;
  }

  private tellUnread(storeId: string, error: unknown): void {
    this.unread += 1;
    if (this.unread <= PACK_UNITS_FAILURES_NAMED) loggedUnread(storeId, error);
  }
}

export async function checkPackUnits(
  reader: MismatchReader,
  storesPerPage = PACK_UNITS_CHECK_STORES,
): Promise<{ packUnitsMismatched: number }> {
  const run = new PackUnitsRun(reader);
  let storeIds = await reader.storesAfter('0', storesPerPage);
  for (let last = storeIds.at(-1); last !== undefined; last = storeIds.at(-1)) {
    await run.check(storeIds);
    storeIds = await reader.storesAfter(last, storesPerPage);
  }
  return { packUnitsMismatched: run.finish() };
}
