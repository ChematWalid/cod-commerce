import { deliveryTag, storeTag } from '@cod/shared';
import { cacheLife, cacheTag } from 'next/cache';
import { internalFetch } from '../lib/internal-api';
import { PROVINCES_CACHE_SECONDS, RELAY_STATUS } from './constants';

/** A provinces answer as the cache keeps it: a status and the JSON text, both serializable. */
export interface CachedUpstreamAnswer {
  readonly status: number;
  readonly body: string;
}

/** The api failed a provinces read; thrown so that the failure is never cached. */
export class ProvincesUpstreamError extends Error {
  override readonly name = 'ProvincesUpstreamError';
  readonly status: number;

  constructor(status: number) {
    super(`provinces read failed with ${String(status)}`);
    this.status = status;
  }
}

/**
 * The store's wilaya list or one wilaya's detail from P3.S1's signed `/store/provinces*`, signed as `storeId` whose
 * id `path` also carries (D3305). Kept in the shared cache per store and path for `PROVINCES_CACHE_SECONDS` and
 * tagged with the store and with where it delivers (D3314): the relay opens a signed route with no rate limit to browsers, so a flood of reads
 * hits the cache. A 404 is kept as an empty answer; any other failure throws and is not cached.
 *
 * @throws ProvincesUpstreamError when the api answers neither 2xx nor 404
 */
export async function loadStoreProvinces(storeId: string, path: string): Promise<CachedUpstreamAnswer> {
  'use cache';
  cacheTag(storeTag(storeId), deliveryTag(storeId));
  cacheLife({ revalidate: PROVINCES_CACHE_SECONDS, expire: PROVINCES_CACHE_SECONDS });
  const upstream = await internalFetch(path, { storeId });
  if (upstream.status === RELAY_STATUS.notFound) return { status: RELAY_STATUS.notFound, body: '' };
  if (!upstream.ok) throw new ProvincesUpstreamError(upstream.status);
  return { status: upstream.status, body: await upstream.text() };
}
