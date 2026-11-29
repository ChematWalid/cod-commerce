/*
 * Settings of the daily purges' resume cursor (#357): where each purge keeps the last business it reached.
 */

/** Valkey key part of a purge's cursor: `{APP_ENV}:purge-cursor:{taskId}`. */
export const PURGE_CURSOR_KEY_PART = 'purge-cursor';

/**
 * How long a cursor outlives its last write: a month of missed runs. One that expires only restarts that purge at the
 * first business, which is what a lost cursor does anyway.
 */
export const PURGE_CURSOR_TTL_SECONDS = 2_592_000;

/** What a stored cursor must look like: a decimal snowflake business id, as tenancy writes them. */
export const PURGE_CURSOR_PATTERN = /^[1-9]\d{0,19}$/;
