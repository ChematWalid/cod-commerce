import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { Redis } from 'ioredis';
import {
  HOST_CACHE_DEFAULT_NAMESPACE,
  hostInvalidateChannel,
  LEGACY_HOST_INVALIDATE_CHANNEL,
} from '../domain/constants';
import type { HostCachePort } from '../domain/ports/host-cache.port';
import type { TenancySignalsPort } from '../domain/ports/tenancy-signals.port';
import { faultLine } from './error-class';
import { OtelTenancySignals } from './tenancy.signals';

const LOG_CONTEXT = 'HostInvalidationSubscriber';

function parseHosts(message: string): readonly string[] {
  const parsed: unknown = JSON.parse(message);
  if (!Array.isArray(parsed) || !parsed.every((host) => typeof host === 'string')) {
    throw new TypeError('expected an array of hosts');
  }
  return parsed;
}

/** What the subscriber deletes in the shared tier when a process of the previous release invalidates. */
export type SharedHostDelete = Pick<HostCachePort, 'delete'>;

/**
 * Drops hosts from this process's memory when any process invalidates them. Owns its connection, because a
 * subscribed connection can issue no other commands.
 *
 * For one release it also hears the legacy channel (D309, removal in #223). A process of the previous release
 * deletes only the legacy key, so for its messages the subscriber also deletes the namespaced key in `shared`.
 */
export class HostInvalidationSubscriber implements OnApplicationBootstrap, OnApplicationShutdown {
  /** Not a constructor argument: the four of those are the wiring. A test replaces it. */
  signals: Pick<TenancySignalsPort, 'invalidationFailed'> = new OtelTenancySignals();

  constructor(
    private readonly redis: Redis,
    private readonly local: HostCachePort,
    private readonly namespace: string = HOST_CACHE_DEFAULT_NAMESPACE,
    private readonly shared?: SharedHostDelete,
  ) {}

  onApplicationBootstrap(): void {
    // Not awaited: boot does not depend on Valkey. ioredis subscribes as soon as it connects.
    void this.start();
  }

  /** Resolves once subscribed. A failure is logged; the in-memory tier still expires by itself. */
  async start(): Promise<void> {
    this.redis.on('message', (channel: string, message: string) => {
      // Every legacy message deletes the shared key too: idempotent, and it cannot tell its sender's release.
      void this.drop(message, channel === LEGACY_HOST_INVALIDATE_CHANNEL);
    });
    try {
      // The legacy channel too, for processes of the previous release during the deploy (D309).
      await this.redis.subscribe(hostInvalidateChannel(this.namespace), LEGACY_HOST_INVALIDATE_CHANNEL);
    } catch (error) {
      this.signals.invalidationFailed();
      Logger.error(faultLine('tenancy.host_invalidation.subscribe_failed', error), LOG_CONTEXT);
    }
  }

  private async deleteShared(hosts: readonly string[]): Promise<void> {
    try {
      await this.shared?.delete(hosts);
    } catch (error) {
      this.signals.invalidationFailed();
      Logger.error(faultLine('tenancy.host_invalidation.delete_failed', error, { hosts }), LOG_CONTEXT);
    }
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }

  private async drop(message: string, onLegacyChannel: boolean): Promise<void> {
    try {
      const hosts = parseHosts(message);
      // Shared tier first: dropping memory first would let a request re-read the stale shared value into memory.
      if (onLegacyChannel) await this.deleteShared(hosts);
      await this.local.delete(hosts);
    } catch (error) {
      this.signals.invalidationFailed();
      Logger.error(faultLine('tenancy.host_invalidation.message_ignored', error), LOG_CONTEXT);
    }
  }
}
