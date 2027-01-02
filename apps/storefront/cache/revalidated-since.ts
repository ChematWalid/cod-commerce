import { useCacheTagKey as tagKeyOf } from './keys';
import { type CacheRedisClient, logCacheWarning } from './redis-connection';

// Next asks getExpiration only about the route's soft tags, so the entry's own tags (from cacheTag) are
// checked here: a tag revalidated after the entry was written, on any instance, makes it a miss.
export async function revalidatedSince(
  client: CacheRedisClient,
  tags: readonly string[],
  since: number,
): Promise<boolean> {
  if (tags.length === 0) return false;
  try {
    const times = await client.mGet(tags.map(tagKeyOf));
    return times.some((time) => time !== null && Number(time) > since);
  } catch (error) {
    // Without the timestamps it cannot tell, so it does not serve the entry.
    logCacheWarning('use_cache_tag_lookup_failed', error);
    return true;
  }
}
