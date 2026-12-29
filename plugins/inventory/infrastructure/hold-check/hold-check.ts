import { describeFailure, quietly } from '@cod/shared';
import { type Gauge, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  HOLD_CHECK_GIVES_UP_AFTER_MS,
  HOLD_CHECK_STORES_PER_PAGE,
  HOLD_FAILURES_NAMED,
  HOLD_MISMATCHES_NAMED,
  HOLD_MISMATCHES_NAMED_PER_STORE,
  INVENTORY_FAILURE_MAX_LENGTH,
  INVENTORY_METER_NAME,
  INVENTORY_METRICS,
} from '../../domain/constants';
import {
  type CheckedStore,
  HoldCheckIncompleteError,
  HoldCheckTooLongError,
  type HoldMismatch,
  holdMismatchesOf,
} from '../../domain/hold-check';
import type { HoldFiguresReader } from './hold-figures.reader';

const LOG_CONTEXT = 'Inventory';

type HoldReader = Pick<HoldFiguresReader, 'storesAfter' | 'figuresOf'>;
type HoldCheckCounts = Readonly<Record<'stores' | 'mismatched', number>>;

let gauge: Gauge | undefined;

const logged = (mismatch: HoldMismatch): void => {
  Logger.error(JSON.stringify({ event: 'inventory.hold_mismatch', ...mismatch }), LOG_CONTEXT);
};

const loggedUnread = ({ businessId, storeId }: CheckedStore, error: unknown): void => {
  const failure = describeFailure(error, INVENTORY_FAILURE_MAX_LENGTH);
  Logger.error(JSON.stringify({ event: 'inventory.hold_check_failed', businessId, storeId, failure }), LOG_CONTEXT);
};

const recordMismatches = (items: number): void => {
  quietly(() => {
    gauge ??= metrics.getMeter(INVENTORY_METER_NAME).createGauge(INVENTORY_METRICS.holdMismatches, {
      description: 'Counted variants whose held units differ from what the open orders hold',
    });
    gauge.record(items);
  });
};

async function* storesOf(reader: HoldReader, perPage: number): AsyncGenerator<CheckedStore> {
  let stores = await reader.storesAfter('0', perPage);
  for (let last = stores.at(-1); last !== undefined; last = stores.at(-1)) {
    yield* stores;
    stores = await reader.storesAfter(last.storeId, perPage);
  }
}

class HoldCheckRun {
  private readonly startedAt = performance.now();
  private stores = 0;
  private mismatched = 0;
  private named = 0;
  private unread = 0;

  constructor(private readonly reader: HoldReader) {}

  assertInTime(): void {
    const ranFor = performance.now() - this.startedAt;
    if (ranFor >= HOLD_CHECK_GIVES_UP_AFTER_MS) throw new HoldCheckTooLongError(this.stores);
  }

  async check(store: CheckedStore): Promise<void> {
    this.stores += 1;
    try {
      this.tell(holdMismatchesOf(store, await this.reader.figuresOf(store)));
    } catch (error: unknown) {
      this.unread += 1;
      if (this.unread <= HOLD_FAILURES_NAMED) loggedUnread(store, error);
    }
  }

  finish(): HoldCheckCounts {
    this.assertInTime();
    if (this.unread > 0) throw new HoldCheckIncompleteError(this.unread);
    recordMismatches(this.mismatched);
    return { stores: this.stores, mismatched: this.mismatched };
  }

  private tell(found: readonly HoldMismatch[]): void {
    const toName = found.slice(0, Math.min(HOLD_MISMATCHES_NAMED_PER_STORE, HOLD_MISMATCHES_NAMED - this.named));
    toName.forEach(logged);
    this.named += toName.length;
    this.mismatched += found.length;
  }
}

export async function checkHolds(
  reader: HoldReader,
  storesPerPage = HOLD_CHECK_STORES_PER_PAGE,
): Promise<HoldCheckCounts> {
  const run = new HoldCheckRun(reader);
  for await (const store of storesOf(reader, storesPerPage)) {
    run.assertInTime();
    await run.check(store);
  }
  return run.finish();
}
