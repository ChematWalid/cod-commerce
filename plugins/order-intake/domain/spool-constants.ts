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
 * is matched by prefix; these are the class 57 operator interventions that end every session.
 */
export const CONNECTION_FAULT_SQLSTATES: readonly string[] = ['57P01', '57P02', '57P03'];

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
];

/** How deep the classifier follows `cause`, `driverError` and an aggregate's `errors`. */
export const CONNECTION_FAULT_MAX_DEPTH = 4;
