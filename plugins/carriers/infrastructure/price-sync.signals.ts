import { quietly } from '@cod/plugin-platform-jobs';
import { type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { CARRIERS_METER_NAME, CARRIERS_METRICS } from '../domain/constants';
import type { PriceSyncSignals } from '../domain/ports/price-sync.port';

const LOG_CONTEXT = 'Carriers';

const count = (meterOf: () => Meter, value: number, on: { carrier_system: string; result: string }): void => {
  quietly(() => {
    meterOf()
      .createCounter(CARRIERS_METRICS.priceSyncs, { description: 'Price syncs ended, by carrier system and result' })
      .add(value, on);
  });
};

const faultedSeries = { carrier_system: 'unknown', result: 'faulted' } as const;

const defaultMeter = (): Meter => metrics.getMeter(CARRIERS_METER_NAME);

/** Starts the alerted series at 0: `increase()` misses the first event of a series born with it. */
export const startPriceSyncSeries = (meterOf: () => Meter = defaultMeter): void => {
  count(meterOf, 0, faultedSeries);
};

/** The price syncs as JSON log lines (ids and codes only) and a counter; a failing meter never reaches the sync. */
export const priceSyncSignalsOn = (meterOf: () => Meter = defaultMeter): PriceSyncSignals => ({
  ended: (sync) => {
    count(meterOf, 1, { carrier_system: sync.system, result: sync.result });
    const line = JSON.stringify({ event: 'carriers.price_sync.ended', ...sync });
    if (sync.result === 'synced') Logger.info(line, LOG_CONTEXT);
    else Logger.warn(line, LOG_CONTEXT);
  },
  faulted: (sync) => {
    count(meterOf, 1, faultedSeries);
    Logger.error(JSON.stringify({ event: 'carriers.price_sync.faulted', ...sync }), LOG_CONTEXT);
  },
});
