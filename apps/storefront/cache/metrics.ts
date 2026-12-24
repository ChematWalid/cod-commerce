import { type Counter, metrics } from '@opentelemetry/api';

/** The storefront's meter; its instruments are a no-op until `instrumentation.ts` registers a reader. */
export const STOREFRONT_METER_NAME = 'cod-storefront';
export const CACHE_LOOKUPS_METRIC = 'storefront_cache_lookups_total';

/** `store`: the host to store LRU; `isr`: pages and routes; `data`: `'use cache'` entries. */
export type CacheLayer = 'store' | 'isr' | 'data';

let lookups: Counter | undefined;

/** Counts one lookup, so the hit ratio of each layer can be read (ADR 0015); a fault here never fails the read. */
export function countCacheLookup(layer: CacheLayer, hit: boolean): void {
  try {
    lookups ??= metrics.getMeter(STOREFRONT_METER_NAME).createCounter(CACHE_LOOKUPS_METRIC, {
      description: 'Storefront cache lookups by layer and result',
    });
    lookups.add(1, { layer, result: hit ? 'hit' : 'miss' });
  } catch {
    // Dropped on purpose: a lost measurement is better than a failed page.
  }
}
