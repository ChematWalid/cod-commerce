import { LRUCache } from 'lru-cache';
import { HOST_LRU_MAX_ENTRIES, HOST_LRU_TTL_MS } from '../domain/constants';
import type { HostCachePort } from '../domain/ports/host-cache.port';
import type { StoreResolution } from '../domain/store-resolution';

/** How an {@link LruHostCache} is bounded. */
export interface LruHostCacheOptions {
  readonly maxEntries?: number;
  readonly ttlMs?: number;
  readonly now?: () => number;
}

/** The process-local tier: least recently used hosts leave past `maxEntries`, and every entry after `ttlMs`. */
export class LruHostCache implements HostCachePort {
  private readonly entries: LRUCache<string, StoreResolution>;

  constructor({ maxEntries, ttlMs, now }: LruHostCacheOptions = {}) {
    this.entries = new LRUCache({
      max: maxEntries ?? HOST_LRU_MAX_ENTRIES,
      // lru-cache expires once age > ttl; the minus one keeps expiry at exactly ttlMs (clocks are whole ms).
      ttl: (ttlMs ?? HOST_LRU_TTL_MS) - 1,
      ttlResolution: 0,
      perf: { now: now ?? Date.now },
    });
  }

  get(host: string): Promise<StoreResolution | null> {
    return Promise.resolve(this.entries.get(host) ?? null);
  }

  set(host: string, value: StoreResolution): Promise<void> {
    this.entries.set(host, value);
    return Promise.resolve();
  }

  delete(hosts: readonly string[]): Promise<void> {
    hosts.forEach((host) => this.entries.delete(host));
    return Promise.resolve();
  }
}
