/** The projection's outbox consumer: part of every delivery's job id. */
export const CUSTOMER_PROJECTION_CONSUMER = 'customers-projection';

/** The nightly rebuild's scheduled task id (D120 heartbeat): the backfill after deploy and the reconcile (D4701). */
export const CUSTOMER_REBUILD_TASK_ID = 'customers-rebuild';

/** 02:30 UTC every day, off the merchants' busy hours in Algeria (UTC+1). */
export const CUSTOMER_REBUILD_SCHEDULE = '30 2 * * *';

/** The rebuild's timeout: one hour, well under the day between runs. */
export const CUSTOMER_REBUILD_TIMEOUT_MS = 3_600_000;

/** Buyer phones one rebuild page reads; each is recounted in its own transaction. */
export const CUSTOMER_REBUILD_PHONE_PAGE = 500;

/** Businesses one rebuild page reads from tenancy's directory. */
export const CUSTOMER_REBUILD_BUSINESS_PAGE = 200;

/** Longest user agent an activity row keeps (rbac's column, as order-ops cuts it). */
export const ACTIVITY_USER_AGENT_MAX_LENGTH = 512;

/** The `event` names of the plugin's structured logs; none carries a phone, a name or an address. */
export const CUSTOMERS_LOG_EVENTS = {
  projectionParked: 'customers.projection.parked',
  projectionSkipped: 'customers.projection.skipped',
  projectionFailed: 'customers.projection.failed',
  rebuildDone: 'customers.rebuild.done',
  rebuildFailed: 'customers.rebuild.failed',
  blockDone: 'customers.block.done',
  blockCancelFailed: 'customers.block.cancel_failed',
} as const;

/** Unshipped orders one page of a block's cancel reads; every page is read before the first cancel. */
export const BLOCK_CANCEL_PAGE = 100;
