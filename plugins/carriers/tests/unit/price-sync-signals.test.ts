import type { Meter } from '@opentelemetry/api';
import { Logger, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { priceSyncSignalsOn, startPriceSyncSeries } from '../../infrastructure/price-sync.signals';
import { configurePriceSync, PRICE_SYNC_TASK_ID, priceSyncTask } from '../../infrastructure/price-sync.task';

const SYNC = { businessId: '1', accountId: '7', system: 'yalidine', result: 'synced' } as const;

describe('price sync signals', () => {
  it('counts an ended sync by system and result only', () => {
    // Arrange
    const added: unknown[] = [];
    const meter = {
      createCounter: (name: string) => ({ add: (value: number, labels: object) => added.push([name, value, labels]) }),
    } as unknown as Meter;

    // Act
    priceSyncSignalsOn(() => meter).ended(SYNC);

    // Assert
    expect(added).toEqual([['carrier_price_syncs_total', 1, { carrier_system: 'yalidine', result: 'synced' }]]);
  });

  it('starts the fault series at zero and counts a fault', () => {
    // Arrange
    const added: unknown[] = [];
    const meter = {
      createCounter: (name: string) => ({ add: (value: number, labels: object) => added.push([name, value, labels]) }),
    } as unknown as Meter;
    vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const series = { carrier_system: 'unknown', result: 'faulted' };

    // Act
    startPriceSyncSeries(() => meter);
    priceSyncSignalsOn(() => meter).faulted({ businessId: '1', accountId: '7', error: 'Error' });

    // Assert
    expect(added).toEqual([
      ['carrier_price_syncs_total', 0, series],
      ['carrier_price_syncs_total', 1, series],
    ]);
    vi.restoreAllMocks();
  });

  it('never lets a broken meter reach the sync', () => {
    // Arrange
    const signals = priceSyncSignalsOn(() => {
      throw new Error('no meter');
    });

    // Act and assert
    expect(() => {
      signals.ended(SYNC);
    }).not.toThrow();
  });
});

describe('the price sync task', () => {
  it('is registered once, beside the others', () => {
    // Arrange
    const other = { id: 'other' } as ScheduledTask;
    const config = { schedulerOptions: { tasks: [other] } } as unknown as RuntimeVendureConfig;

    // Act
    const tasks = configurePriceSync(configurePriceSync(config)).schedulerOptions.tasks;

    // Assert
    expect(tasks).toEqual([other, priceSyncTask]);
    expect(priceSyncTask.id).toBe(PRICE_SYNC_TASK_ID);
  });
});
