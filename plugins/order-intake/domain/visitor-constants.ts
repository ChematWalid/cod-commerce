/*
 * Operational settings of visitor tracking and the live visitor count (D3417, D3423): the Valkey buffer, the live
 * window, the flush into `visitor_event` and its retention. Tuning any of them is a one-line change here.
 */

/** Valkey key part of the beacon buffer stream: `{APP_ENV}:visitors:beacon` (D3417). */
export const VISITOR_STREAM_KEY_PART = 'visitors:beacon';

/** Valkey key part of a store's live set: `{APP_ENV}:live:{storeId}` (D3423). */
export const LIVE_KEY_PART = 'live';

/**
 * UTF-8 bytes of a page view's path the stream and `visitor_event` keep (#355): a longer path is clipped on a character
 * boundary. A browser's `location.pathname` is percent-encoded ASCII, so a real path is never clipped; the contract's
 * 512 characters of four-byte text would be 2 KB.
 */
export const VISITOR_PATH_MAX_BYTES = 1024;

/** UTF-8 bytes of a referrer kept (#355); a longer one is clipped on a character boundary. */
export const VISITOR_REFERRER_MAX_BYTES = 512;

/**
 * UTF-8 bytes of a page view's attribution as JSON (#355): above it the attribution is dropped and the page view kept.
 * Seven fields of Arabic campaign names fit; seven fields of 200 emoji (5.6 KB) do not.
 */
export const VISITOR_ATTRIBUTION_MAX_BYTES = 2048;

/** What a stream entry costs besides its path, referrer and attribution: ids, field names and Valkey's overhead. */
export const VISITOR_ENTRY_FIXED_BYTES = 256;

/** The most one stream entry can weigh once its fields are bounded. */
export const VISITOR_ENTRY_MAX_BYTES =
  VISITOR_PATH_MAX_BYTES + VISITOR_REFERRER_MAX_BYTES + VISITOR_ATTRIBUTION_MAX_BYTES + VISITOR_ENTRY_FIXED_BYTES;

/**
 * The Valkey memory the beacon stream may take at most (#356): 64 MiB, a small share of `maxmemory` next to the spool
 * (D3487), the queues and the cache. `VISITOR_STREAM_MAX` × `VISITOR_ENTRY_MAX_BYTES` stays under it.
 */
export const VISITOR_STREAM_BYTE_BUDGET = 67_108_864;

/**
 * Entries the beacon stream keeps at most (`XADD MAXLEN ~`): above the 15 000 page views the platform cap lets in
 * between two flushes, and bounded by bytes through {@link VISITOR_STREAM_BYTE_BUDGET}. When the flush stalls longer,
 * the oldest entries are trimmed: visitor analytics are best effort, never an order.
 */
export const VISITOR_STREAM_MAX = 16_000;

/**
 * The key of the platform-wide buckets, `storefront-visitor-platform` and `storefront-abandoned-platform` (#355): one
 * bucket for every store together.
 */
export const PLATFORM_BUCKET_KEY = 'platform';

/**
 * Share of Valkey's `maxmemory` above which the visitor buffer writes nothing (#356): analytics give way first, below
 * the cache's guard (60 %, ADR 0006) and well below the queues' and the spool's room, so a flood of page views can
 * never make the shared `noeviction` Valkey refuse a spooled order.
 */
export const VISITOR_SHED_MEMORY_RATIO = 0.5;

/** How long one `INFO memory` reading is trusted before the next hit reads it again: a few seconds, one read each. */
export const VISITOR_MEMORY_CHECK_INTERVAL_MS = 5000;

/** Counts page views written nowhere, by reason (#355, #356): Valkey too full, or over a store's flush budget. */
export const VISITOR_DROPPED_METRIC = 'visitor_events_dropped_total';

/** A device counts as live for this long after its last beacon or page view (D3423). */
export const LIVE_TTL_SECONDS = 60;

/**
 * A store's live set expires this long after its last write (two live windows), so a store nobody visits leaves no
 * key behind.
 */
export const LIVE_KEY_EXPIRE_SECONDS = 120;

/** Valkey command timeout of the visitor client: an outage costs a buyer's beacon one short wait, then it is dropped. */
export const VISITOR_VALKEY_TIMEOUT_MS = 250;

/** At most one warning per operation in this window while Valkey is down; the rest are logged at debug. */
export const VISITOR_FAULT_WARN_INTERVAL_MS = 60_000;

/** The flush's scheduled task id (D120 heartbeat). */
export const VISITOR_FLUSH_TASK_ID = 'visitor-flush';

/** Every 30 seconds (six-field cron, seconds first): the stream drains about as fast as the beacons arrive. */
export const VISITOR_FLUSH_SCHEDULE = '*/30 * * * * *';

/** Stream entries one flush batch reads, inserts and deletes. */
export const VISITOR_FLUSH_BATCH = 500;

/** Batches one run drains at most; a larger backlog goes to the next run, 30 seconds later. */
export const VISITOR_FLUSH_MAX_BATCHES = 40;

/**
 * Page views of one store one flush run writes at most (#355); the rest of that store's entries in the run are deleted
 * unwritten and counted in `visitor_events_dropped_total`. Ten thousand a minute is far above a real store's traffic,
 * and keeps one flooded store from taking the drain, the event table and the session table from the others.
 */
export const VISITOR_FLUSH_STORE_EVENT_BUDGET = 5000;

/** The flush task's timeout: shorter than its period, so two runs of one instance never overlap for long. */
export const VISITOR_FLUSH_TIMEOUT_MS = 25_000;

/** The partitioned table of buffered visits (D3417). */
export const VISITOR_EVENT_TABLE = 'visitor_event';

/** Days of `visitor_event` partitions kept behind today; older ones are dropped (30-day retention). */
export const VISITOR_EVENT_RETAIN_DAYS = 30;

/** Daily partitions made ahead of today, as the inbound webhooks'. */
export const VISITOR_EVENT_PREMAKE_DAYS = 7;

/** Days a `visitor_session` row is kept after its device was last seen (D3483), as an abandoned checkout's. */
export const VISITOR_SESSION_RETAIN_DAYS = 90;

/** The visitor session purge's scheduled task id (D120 heartbeat). */
export const VISITOR_SESSION_PURGE_TASK_ID = 'visitor-session-purge';

/**
 * Minutes between two session purge runs (#355): every ten minutes, so the deletes keep up with the most sessions the
 * platform cap lets in (see `visitorSessionPurgeCapacityPerDay`), instead of one daily run of four minutes.
 */
export const VISITOR_SESSION_PURGE_INTERVAL_MINUTES = 10;

/** Every {@link VISITOR_SESSION_PURGE_INTERVAL_MINUTES} minutes: a missed run is made up by the next. */
export const VISITOR_SESSION_PURGE_SCHEDULE = `*/${String(VISITOR_SESSION_PURGE_INTERVAL_MINUTES)} * * * *`;

/** Businesses one purge page reads from tenancy's directory: the most it answers. */
export const VISITOR_SESSION_PURGE_BUSINESS_PAGE = 500;

/** Rows one purge statement deletes, oldest `(lastSeenAt, id)` first: short statements, no long locks. */
export const VISITOR_SESSION_PURGE_BATCH_SIZE = 2000;

/**
 * The longest one purge statement is assumed to take, for the throughput check: a pessimistic second for 2000 rows
 * found through the `(businessId, lastSeenAt)` index (they usually take a few tens of milliseconds).
 */
export const VISITOR_SESSION_PURGE_BATCH_ASSUMED_MS = 1000;

/** The purge task's timeout: five minutes, as the partition maintenance's. */
export const VISITOR_SESSION_PURGE_TIMEOUT_MS = 300_000;

/** How long one purge run deletes before it stops between batches, under the timeout; the next run deletes the rest. */
export const VISITOR_SESSION_PURGE_BUDGET_MS = 240_000;
