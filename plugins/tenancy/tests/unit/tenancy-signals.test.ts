import type { ArgumentsHost } from '@nestjs/common';
import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import type { Redis } from 'ioredis';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { StorefrontStoreRefusedError, StorefrontStoreRefusedFilter } from '../../api/storefront-store-refused.filter';
import { ValkeyHostCache } from '../../infrastructure/valkey-host-cache';

const counted: { name: string; value: number; labels: unknown }[] = [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({
        add: (value: number, labels: unknown) => counted.push({ name, value, labels }),
      }),
    }),
  } as unknown as MeterProvider);
});

describe('the store refusal counter (S4)', () => {
  it('counts each refused call once by its reason, and still answers 404 empty', () => {
    // Arrange
    const status = vi.fn(() => ({ end: vi.fn() }));
    const host = { switchToHttp: () => ({ getResponse: () => ({ status }) }) } as unknown as ArgumentsHost;
    const filter = new StorefrontStoreRefusedFilter();

    // Act
    filter.catch(new StorefrontStoreRefusedError('unsigned'), host);
    filter.catch(new StorefrontStoreRefusedError(), host);

    // Assert
    expect(status).toHaveBeenCalledWith(404);
    expect(counted).toEqual([
      { name: 'tenancy_store_refusals_total', value: 1, labels: { reason: 'unsigned' } },
      { name: 'tenancy_store_refusals_total', value: 1, labels: { reason: 'unknown' } },
    ]);
  });
});

describe('the host cache outage log (S4, S11)', () => {
  it('logs the first failed read as a JSON event with the error class only, then stays quiet', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const redis = { get: () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.9:6379')) } as unknown as Redis;
    const cache = new ValkeyHostCache(redis);

    // Act
    await cache.get('a.example.test');
    await cache.get('b.example.test');

    // Assert
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(warn.mock.calls[0]?.[0] as string)).toEqual({
      event: 'tenancy.host_cache.read_failed',
      errorClass: 'Error',
    });
  });
});
