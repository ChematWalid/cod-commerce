/** The largest request body the guard reads (D112); a bigger one is answered with 413. */
export const INTERNAL_BODY_LIMIT_BYTES = 102_400;

/** The logger context of the guard. */
export const INTERNAL_GUARD_LOG_CONTEXT = 'InternalOnlyGuard';

/** The URL prefix of the inbound gateway (D109). */
export const WEBHOOK_ROUTE_PREFIX = '/webhooks';

/** The most bytes a webhook body may have after decompression (D109); one more answers 413. */
export const WEBHOOK_BODY_LIMIT_BYTES = 262_144;

/** The only tokens a subscription check gets back (D5413): nothing a browser or a header could read as more than text. */
export const SUBSCRIPTION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** Seconds a sender is told to wait while the gateway is switched off. */
export const WEBHOOK_RETRY_AFTER_SECONDS = 60;

/** The operational flag that switches the gateway off (D116). */
export const INBOUND_WEBHOOKS_FLAG = 'inbound-webhooks.enabled';

/** The job queue that processes stored webhooks (D101). */
export const INBOUND_WEBHOOKS_QUEUE = 'inbound-webhooks' as const;

/** The meter the platform's metrics live on, and the gateway's counter of requests by answer (P4 phase-end S6). */
export const WEBHOOKS_METER_NAME = 'cod-platform';
export const INBOUND_WEBHOOKS_METRIC = 'inbound_webhooks_total';

/** The gateway's other signals (issue 557): the answer to a verified sender, the runs behind it and the guard's refusals. */
export const WEBHOOK_METRICS = {
  ackDuration: 'inbound_webhook_ack_seconds',
  processing: 'inbound_webhook_processing_total',
  processingDuration: 'inbound_webhook_processing_seconds',
  internalRejections: 'internal_only_rejections_total',
} as const;

/** How one run of a stored webhook ended: `retry` is tried again, `failed` is over. */
export const PROCESS_RESULTS = ['processed', 'ignored', 'retry', 'failed'] as const;
export type ProcessResult = (typeof PROCESS_RESULTS)[number];

/** Bucket edges in seconds, around the SLOs: an answer within 1 s (p99), a webhook processed within 2 min (p95). */
export const ACK_BUCKETS_SECONDS = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
export const PROCESSING_BUCKETS_SECONDS = [0.1, 0.5, 1, 5, 15, 30, 60, 120, 300, 900, 3600];

export const WEBHOOK_SPANS = { receive: 'webhook.receive', process: 'webhook.process' } as const;

/** The `provider` label of a request whose path segment no registered handler vouched for: the segment is the caller's. */
export const UNKNOWN_PROVIDER_LABEL = 'unknown';

/** The Vendure log context of the gateway. */
export const WEBHOOKS_LOG_CONTEXT = 'InboundWebhooks';

/** The tables of the gateway (D106, D108). */
export const INBOUND_WEBHOOK_TABLE = 'inbound_webhook';
export const INBOUND_WEBHOOK_KEY_TABLE = 'inbound_webhook_key';

/** Days of partitions made ahead of the current one, kept behind it, and before the payload is cleared (D107). */
export const INBOUND_PREMAKE_DAYS = 7;
export const INBOUND_RETAIN_DAYS = 90;
export const INBOUND_SCRUB_AFTER_DAYS = 14;

/** Column limits. */
export const EVENT_KEY_MAX_LENGTH = 128;
export const CONTENT_TYPE_MAX_LENGTH = 100;
export const INBOUND_LAST_ERROR_MAX_LENGTH = 500;

const DAY_MS = 86_400_000;

/** A dedupe key is kept this long after it was first seen (D107). */
export const KEY_RETENTION_MS = 30 * DAY_MS;

/** Keys one purge batch deletes, and how long a run keeps taking batches (D107). */
export const KEY_PURGE_BATCH_SIZE = 5000;
export const KEY_PURGE_BUDGET_MS = 40_000;

/** The purge's scheduled task and its schedule (04:15 UTC daily). */
export const KEY_PURGE_TASK_ID = 'inbound-webhook-key-purge';
export const KEY_PURGE_SCHEDULE = '15 4 * * *';

/** The reconciler's name for the gateway's rows (D105). */
export const INBOUND_RECONCILE_SOURCE = 'inbound-webhook';

/** A received row is left to its job for this long before the reconciler looks at it. */
export const INBOUND_QUIET_MS = 60_000;

/** The reconciler looks no further back than this. */
export const INBOUND_RECONCILE_WINDOW_MS = 7 * DAY_MS;

/** What the reconciler writes to `lastError` of a row that used every attempt (D105). */
export const INBOUND_EXHAUSTED_ERROR = 'reconciler: attempts exhausted';

/** The demo provider (D110): the URL segment, the header of its signature and the optional header of its event id. */
export const DEMO_PROVIDER = 'demo';
export const DEMO_SIGNATURE_HEADER = 'x-demo-signature';
export const DEMO_EVENT_HEADER = 'x-demo-event-id';

/** Where the demo provider's signing secret lives in the tenant secret store. */
export const DEMO_SECRET_PROVIDER = 'demo-webhook';
export const DEMO_SECRET_REF = 'signing';

/** The demo consumer of the outbox topic the demo handler writes (D110). */
export const DEMO_CONSUMER = 'demo-log';
export const DEMO_TOPIC = 'platform.demo' as const;
export const DEMO_QUEUE = 'order-effects' as const;
export const STORE_REFUSALS_METRIC = 'tenancy_store_refusals_total';
