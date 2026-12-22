import { quietly } from '@cod/plugin-platform-jobs';
import { type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { CARRIERS_METER_NAME } from '../domain/constants';
import type { PriceSyncSignals } from '../domain/ports/price-sync.port';

const LOG_CONTEXT = 'Carriers';

/** Price syncs of an account that ended, by carrier system and result. */
export const PRICE_SYNCS_METRIC = 'carrier_price_syncs_total';

/** The price syncs as JSON log lines (ids and codes only) and a counter; a failing meter never reaches the sync. */
export const priceSyncSignalsOn = (
  meterOf: () => Meter = () => metrics.getMeter(CARRIERS_METER_NAME),
): PriceSyncSignals => ({
  ended: (sync) => {
    quietly(() => {
      meterOf()
        .createCounter(PRICE_SYNCS_METRIC, { description: 'Price syncs ended, by carrier system and result' })
        .add(1, { carrier_system: sync.system, result: sync.result });
    });
    const line = JSON.stringify({ event: 'carriers.price_sync.ended', ...sync });
    if (sync.result === 'synced') Logger.info(line, LOG_CONTEXT);
    else Logger.warn(line, LOG_CONTEXT);
  },
  faulted: (sync) => {
    Logger.error(JSON.stringify({ event: 'carriers.price_sync.faulted', ...sync }), LOG_CONTEXT);
  },
});
