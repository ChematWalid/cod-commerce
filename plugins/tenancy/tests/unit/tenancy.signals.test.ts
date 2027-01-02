import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import type { Redis } from 'ioredis';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HostInvalidator } from '../../infrastructure/host-invalidator';
import { OtelTenancySignals } from '../../infrastructure/tenancy.signals';
import { ValkeySnowflakeGenerator } from '../../infrastructure/valkey-snowflake.generator';
import { RecordingTenancySignals } from './recording-signals';

const added: { name: string; value: number; labels?: unknown }[] = [];

beforeAll(() => {
  const instrument = (name: string) => ({
    add: (value: number, labels?: unknown) => added.push({ name, value, labels }),
    record: (value: number) => added.push({ name, value }),
  });
  metrics.setGlobalMeterProvider({
    getMeter: () => ({ createCounter: instrument, createHistogram: instrument }),
  } as unknown as MeterProvider);
});

beforeEach(() => {
  added.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OtelTenancySignals', () => {
  it('counts each signal and times the database lookup', async () => {
    // Arrange
    const signals = new OtelTenancySignals();

    // Act
    signals.resolved('valkey');
    signals.leaseEvent('lost');
    signals.invalidationFailed();
    await expect(signals.lookUp(() => Promise.resolve(1))).resolves.toBe(1);

    // Assert
    expect(added.slice(0, 3)).toEqual([
      { name: 'tenancy_host_resolutions_total', value: 1, labels: { tier: 'valkey' } },
      { name: 'tenancy_snowflake_lease_events_total', value: 1, labels: { event: 'lost' } },
      { name: 'tenancy_host_invalidation_failures_total', value: 1, labels: undefined },
    ]);
    expect(added[3]?.name).toBe('tenancy_resolve_host_duration_seconds');
  });

  it('counts a refused archive by its reason and logs which store', () => {
    const logged = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);

    new OtelTenancySignals().archiveRefused({ businessId: '7', storeId: '11', code: 'returns.store-has-open-returns' });

    expect(added).toEqual([
      {
        name: 'tenancy_store_archives_refused_total',
        value: 1,
        labels: { reason: 'returns.store-has-open-returns' },
      },
    ]);
    expect(JSON.parse(logged.mock.calls[0]?.[0] ?? '')).toEqual({
      ...{ event: 'tenancy.store_archive_refused', businessId: '7', storeId: '11' },
      code: 'returns.store-has-open-returns',
    });
  });

  it('starts every series at 0', () => {
    // Act
    new OtelTenancySignals().onApplicationBootstrap();

    // Assert
    expect(added.every((point) => point.value === 0)).toBe(true);
    expect(added).toContainEqual({ name: 'tenancy_snowflake_lease_events_total', value: 0, labels: { event: 'lost' } });
    expect(added).toContainEqual({ name: 'tenancy_store_refusals_total', value: 0, labels: { reason: 'unsigned' } });
  });
});

describe('snowflake lease events (#550)', () => {
  it('counts a lease, a renewal, then a loss that logs tenancy.snowflake.lease_lost and takes a new one', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger, 'info').mockImplementation(() => undefined);
    const replies = [1, 0];
    const redis = {
      set: () => Promise.resolve('OK'),
      eval: () => Promise.resolve(replies.shift() ?? 1),
      disconnect: () => undefined,
    } as unknown as Redis;
    const signals = new RecordingTenancySignals();
    const generator = new ValkeySnowflakeGenerator(redis, {}, signals);

    // Act
    await generator.onApplicationBootstrap();
    await generator.renew();
    await generator.renew();
    await generator.onApplicationShutdown();

    // Assert
    expect(signals.seen).toEqual(['lease:leased', 'lease:renewed', 'lease:lost', 'lease:leased']);
    expect(JSON.parse(warn.mock.calls[0]?.[0] as string)).toEqual({
      event: 'tenancy.snowflake.lease_lost',
      workerId: 0,
    });
  });

  it('counts a lease that could not be taken as failed', async () => {
    // Arrange
    vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const redis = {
      set: () => Promise.reject(new Error('down')),
      disconnect: () => undefined,
    } as unknown as Redis;
    const signals = new RecordingTenancySignals();
    const generator = new ValkeySnowflakeGenerator(redis, {}, signals);

    // Act
    await generator.onApplicationBootstrap();
    await generator.onApplicationShutdown();

    // Assert
    expect(signals.seen).toEqual(['lease:failed']);
  });
});

describe('host invalidation failures (#550)', () => {
  it('counts a delete that failed', async () => {
    // Arrange
    vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    vi.useFakeTimers();
    const signals = new RecordingTenancySignals();
    const shared = {
      delete: () => Promise.reject(new Error('down')),
      publish: () => Promise.resolve(),
      close: () => undefined,
    };
    const invalidator = new HostInvalidator(
      shared,
      { get: () => Promise.resolve(null), set: () => Promise.resolve(), delete: () => Promise.resolve() },
      { findCustomDomains: () => Promise.resolve([]) },
      'localhost',
    );
    invalidator.signals = signals;

    // Act
    await invalidator.invalidateHosts(['a.localhost']);
    vi.useRealTimers();

    // Assert
    expect(signals.seen).toEqual(['invalidationFailed']);
  });
});
