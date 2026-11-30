import { LRUCache } from 'lru-cache';
import { STORE_AVAILABILITY_MAX_ENTRIES, STORE_AVAILABILITY_TTL_MS } from '../domain/constants';
import type { AvailabilityCache } from '../domain/ports/availability-cache.port';
import type { TownAvailability } from '../domain/ports/town-availability.port';

/** How an {@link LruAvailabilityCache} is bounded. */
export interface LruAvailabilityCacheOptions {
  readonly maxEntries?: number;
  readonly ttlMs?: number;
  readonly now?: () => number;
}

/** The process-local cache of narrowed wilayas: least recently read keys leave past `maxEntries`. */
export class LruAvailabilityCache implements AvailabilityCache {
  // Boxed because lru-cache cannot store `null`, which here caches "not narrowed".
  private readonly entries: LRUCache<string, { readonly value: TownAvailability | null }>;

  constructor({ maxEntries, ttlMs, now }: LruAvailabilityCacheOptions = {}) {
    this.entries = new LRUCache({
      max: maxEntries ?? STORE_AVAILABILITY_MAX_ENTRIES,
      // lru-cache expires once age > ttl; the minus one keeps expiry at exactly ttlMs (clocks are whole ms).
      ttl: (ttlMs ?? STORE_AVAILABILITY_TTL_MS) - 1,
      ttlResolution: 0,
      perf: { now: now ?? Date.now },
    });
  }

  get(key: string): TownAvailability | null | undefined {
    return this.entries.get(key)?.value;
  }

  set(key: string, value: TownAvailability | null): void {
    this.entries.set(key, { value });
  }
}
