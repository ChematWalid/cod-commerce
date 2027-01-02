import { failFastRedis } from '@cod/shared/valkey';
import type { Provider } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { Redis } from 'ioredis';
import { ResolveHostService } from '../application/resolve-host.service';
import { HOST_LOCAL_CACHE, HOST_SHARED_CACHE, STORE_HOST_INVALIDATOR } from '../application/tokens';
import { HOST_CACHE_COMMAND_TIMEOUT_MS } from '../domain/constants';
import type { HostCachePort } from '../domain/ports/host-cache.port';
import { HostInvalidationSubscriber } from './host-invalidation.subscriber';
import { HostInvalidator } from './host-invalidator';
import { LruHostCache } from './lru';
import { PlatformStoreLookup } from './platform-store-lookup';
import { OtelTenancySignals } from './tenancy.signals';
import { ValkeyHostCache } from './valkey-host-cache';
import { faultLine } from './error-class';

const LOG_CONTEXT = 'HostResolution';

/** What the host resolver needs to know about its deployment. */
export interface HostResolutionOptions {
  readonly redisUrl: string;
  readonly platformDomain: string;
  /** Namespaces the shared cache and its invalidations; the server passes `APP_ENV`. */
  readonly cacheNamespace?: string;
}

const hostCacheRedis = (redisUrl: string): Redis =>
  failFastRedis(redisUrl, { name: 'tenancy-host-cache', timeoutMs: HOST_CACHE_COMMAND_TIMEOUT_MS });

function loggingFaults(redis: Redis): Redis {
  redis.on('error', (error: Error) => {
    Logger.warn(faultLine('tenancy.valkey.host_cache.error', error), LOG_CONTEXT);
  });
  return redis;
}

/**
 * The host resolver's providers. `options` is read when Nest builds them, after `TenancyPlugin.init`.
 * Commands fail fast so a Valkey outage falls through to the database; the subscriber retries for ever, so it
 * subscribes whenever Valkey comes back.
 */
export function hostResolutionProviders(options: () => HostResolutionOptions): Provider[] {
  return [
    OtelTenancySignals,
    { provide: HOST_LOCAL_CACHE, useFactory: () => new LruHostCache() },
    {
      provide: HOST_SHARED_CACHE,
      useFactory: () =>
        new ValkeyHostCache(loggingFaults(hostCacheRedis(options().redisUrl)), options().cacheNamespace),
    },
    {
      provide: HostInvalidationSubscriber,
      useFactory: (local: HostCachePort) =>
        new HostInvalidationSubscriber(
          loggingFaults(new Redis(options().redisUrl, { maxRetriesPerRequest: null })),
          local,
          options().cacheNamespace,
        ),
      inject: [HOST_LOCAL_CACHE],
    },
    {
      provide: ResolveHostService,
      useFactory: (
        local: HostCachePort,
        shared: HostCachePort,
        lookup: PlatformStoreLookup,
        signals: OtelTenancySignals,
      ) => new ResolveHostService({ local, shared, lookup, signals, platformDomain: options().platformDomain }),
      inject: [HOST_LOCAL_CACHE, HOST_SHARED_CACHE, PlatformStoreLookup, OtelTenancySignals],
    },
    {
      provide: HostInvalidator,
      useFactory: (shared: ValkeyHostCache, local: HostCachePort, lookup: PlatformStoreLookup) =>
        new HostInvalidator(shared, local, lookup, options().platformDomain),
      inject: [HOST_SHARED_CACHE, HOST_LOCAL_CACHE, PlatformStoreLookup],
    },
    { provide: STORE_HOST_INVALIDATOR, useExisting: HostInvalidator },
  ];
}
