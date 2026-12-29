import { quietly } from '@cod/shared';
import { type Gauge, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  HOLD_CHECK_STORES_PER_PAGE,
  HOLD_MISMATCHES_NAMED,
  HOLD_MISMATCHES_NAMED_PER_STORE,
  INVENTORY_METER_NAME,
  INVENTORY_METRICS,
} from '../../domain/constants';
import { type HoldMismatch, holdMismatchesOf } from '../../domain/hold-check';
import type { HoldFiguresReader } from './hold-figures.reader';

const LOG_CONTEXT = 'Inventory';
let gauge: Gauge | undefined;

const logged = (mismatch: HoldMismatch): void => {
  Logger.error(JSON.stringify({ event: 'inventory.hold_mismatch', ...mismatch }), LOG_CONTEXT);
};

const recordMismatches = (items: number): void => {
  quietly(() => {
    gauge ??= metrics.getMeter(INVENTORY_METER_NAME).createGauge(INVENTORY_METRICS.holdMismatches, {
      description: 'Counted variants whose held units differ from what the open orders hold',
    });
    gauge.record(items);
  });
};

export async function checkHolds(
  reader: Pick<HoldFiguresReader, 'storesAfter' | 'figuresOf'>,
  storesPerPage = HOLD_CHECK_STORES_PER_PAGE,
): Promise<{ stores: number; mismatched: number }> {
  let checked = 0;
  let mismatched = 0;
  let named = 0;
  let stores = await reader.storesAfter('0', storesPerPage);
  for (let last = stores.at(-1); last !== undefined; last = stores.at(-1)) {
    for (const store of stores) {
      const found = holdMismatchesOf(store, await reader.figuresOf(store));
      const toName = found.slice(0, Math.min(HOLD_MISMATCHES_NAMED_PER_STORE, HOLD_MISMATCHES_NAMED - named));
      toName.forEach(logged);
      named += toName.length;
      mismatched += found.length;
    }
    checked += stores.length;
    stores = await reader.storesAfter(last.storeId, storesPerPage);
  }
  recordMismatches(mismatched);
  return { stores: checked, mismatched };
}
