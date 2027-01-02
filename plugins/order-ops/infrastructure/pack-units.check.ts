import { attemptEach, describeFailure, quietly } from '@cod/shared';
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
  private named = 0;

  constructor(
    private readonly reader: MismatchReader,
    private readonly storesPerPage: number,
  ) {}

  async mismatches(): Promise<number> {
    try {
      await this.readAll();
    } catch (error: unknown) {
      if (this.mismatched > 0) recordMismatches(this.mismatched);
      throw error;
    }
    recordMismatches(this.mismatched);
    return this.mismatched;
  }

  private readAll(): Promise<void> {
    return attemptEach(this.storesOfUnreadPages(), {
      work: (storeId) => this.read([storeId]),
      failed: (storeId, error) => {
        this.named += 1;
        if (this.named <= PACK_UNITS_FAILURES_NAMED) loggedUnread(storeId, error);
      },
      error: (stores) => new PackUnitsCheckIncompleteError(stores),
    });
  }

  private async *storesOfUnreadPages(): AsyncGenerator<string> {
    let page = await this.reader.storesAfter('0', this.storesPerPage);
    for (let last = page.at(-1); last !== undefined; last = page.at(-1)) {
      if (!(await this.isRead(page))) yield* page;
      page = await this.reader.storesAfter(last, this.storesPerPage);
    }
  }

  private isRead(page: readonly string[]): Promise<boolean> {
    return this.read(page).then(
      () => true,
      () => false,
    );
  }

  private async read(storeIds: readonly string[]): Promise<void> {
    const found = await this.reader.mismatchesIn(storeIds);
    found.slice(0, Math.max(0, CONSISTENCY_DRIFT_LOG_MAX - this.mismatched)).forEach(logged);
    this.mismatched += found.length;
  }
}

export async function checkPackUnits(
  reader: MismatchReader,
  storesPerPage = PACK_UNITS_CHECK_STORES,
): Promise<{ packUnitsMismatched: number }> {
  return { packUnitsMismatched: await new PackUnitsRun(reader, storesPerPage).mismatches() };
}
