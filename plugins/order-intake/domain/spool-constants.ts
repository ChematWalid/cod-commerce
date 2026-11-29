/*
 * Operational settings of the degraded-mode intake spool (D3417, D3424): the Valkey stream, its cap, the replay task
 * and what counts as Postgres being unreachable. Tuning any of them is a one-line change here.
 */

/** Valkey key part of the spool stream: `{APP_ENV}:intake:spool` (D3417, system-design §2.2). */
export const INTAKE_SPOOL_KEY_PART = 'intake:spool';

/**
 * Entries the spool holds at most (D3417). A full spool refuses the next submit (503) instead of trimming its oldest
 * entry: every entry is an order a buyer was told was received.
 */
export const INTAKE_SPOOL_MAX = 50_000;

/**
 * Entries one store may hold in the spool at most: a fixed share of {@link INTAKE_SPOOL_MAX}, so one store's flood can
 * never refuse every other store's buyers (D3493).
 */
export const INTAKE_SPOOL_STORE_MAX = 5000;

/** Valkey key part of a spooled quote hash's marker: `{APP_ENV}:intake:spool:hash:<quoteHash>` (D3493). */
export const INTAKE_SPOOL_HASH_KEY_PART = 'intake:spool:hash';

/** Valkey key part of a store's spool share counter: `{APP_ENV}:intake:spool:store:<storeId>` (D3493). */
export const INTAKE_SPOOL_STORE_KEY_PART = 'intake:spool:store';

/** Valkey key part of the replay attempt counts, one hash field per stream id (D3493). */
export const INTAKE_SPOOL_ATTEMPTS_KEY_PART = 'intake:spool:attempts';

/** Valkey key part of the dead-letter stream: `{APP_ENV}:intake:spool:dead` (D3493). */
export const INTAKE_SPOOL_DEAD_KEY_PART = 'intake:spool:dead';

/**
 * How long a quote hash's marker and a store's share counter live without a delete: a week, far past any outage the
 * spool covers. A marker that expires first only lets a resend in again, which the replay places at most once.
 */
export const INTAKE_SPOOL_MARKER_TTL_SECONDS = 604_800;

/** Seconds the dead-letter stream lives after its last entry: the hold retention (D3411), 30 days. */
export const INTAKE_SPOOL_DEAD_TTL_SECONDS = 2_592_000;

/** Failed replays of one entry before it moves to the dead-letter stream: about ten minutes of runs. */
export const INTAKE_SPOOL_MAX_ATTEMPTS = 20;

/** Valkey command timeout of the spool client: a down Valkey costs a submit one short wait, then 503. */
export const INTAKE_SPOOL_TIMEOUT_MS = 500;

/** The version written into every spool entry, so a later shape can tell an older entry apart. */
export const INTAKE_SPOOL_ENTRY_VERSION = '1';

/** The replay's scheduled task id (D120 heartbeat). */
export const INTAKE_SPOOL_REPLAY_TASK_ID = 'intake-spool-replay';

/** Every 30 seconds (six-field cron, seconds first): a recovered Postgres drains the spool within half a minute. */
export const INTAKE_SPOOL_REPLAY_SCHEDULE = '*/30 * * * * *';

/** The replay task's timeout: shorter than its period. */
export const INTAKE_SPOOL_REPLAY_TIMEOUT_MS = 25_000;

/**
 * How long one replay run places orders before it stops between entries: under the task's timeout, which only abandons
 * the run's promise, so two runs never overlap. Entries left wait for the next run.
 */
export const INTAKE_SPOOL_REPLAY_BUDGET_MS = 20_000;

/** Entries one replay batch reads. */
export const INTAKE_SPOOL_REPLAY_BATCH = 100;

/** Batches one replay run reads at most; the budget usually stops it first. */
export const INTAKE_SPOOL_REPLAY_MAX_BATCHES = 50;

/**
 * Postgres SQLSTATEs that mean the server cannot be reached or is going away (D3424): class 08 (connection exception)
 * is matched by prefix; these are the class 57 operator interventions that end every session, and `53300` (too many
 * connections), which, with the pool's checkout timeout, makes the spool shed load as well (D3486).
 */
export const CONNECTION_FAULT_SQLSTATES: readonly string[] = ['57P01', '57P02', '57P03', '53300'];

/**
 * SQLSTATEs a replay expects while it competes with live traffic after a recovery (D3488): lock timeout, statement
 * timeout, deadlock and serialization failure. They are retried, never held for review.
 */
export const TRANSIENT_FAULT_SQLSTATES: readonly string[] = ['55P03', '57014', '40P01', '40001'];

/** The SQLSTATE class of connection exceptions. */
export const CONNECTION_EXCEPTION_SQLSTATE_CLASS = '08';

/** Node socket error codes of an unreachable or dropped database connection. */
export const CONNECTION_FAULT_SOCKET_CODES: readonly string[] = [
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
];

/**
 * Messages node-postgres and its pool throw without a code when the connection drops or none can be had: matched
 * from the start of the message only.
 */
export const CONNECTION_FAULT_MESSAGE_PREFIXES: readonly string[] = [
  'Connection terminated',
  'timeout exceeded when trying to connect',
  'Client has encountered a connection error and is not queryable',
  'Client was closed and is not queryable',
];

/** How deep the classifier follows `cause`, `driverError` and an aggregate's `errors`. */
export const CONNECTION_FAULT_MAX_DEPTH = 4;
