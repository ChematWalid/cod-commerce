import type { PermissionKey } from '@cod/shared';

/** What shows or hides a control; the server checks every call again. */
export const PROCESS_KEY: PermissionKey = 'orders.returns.process';
export const CREATE_KEY: PermissionKey = 'orders.returns.create';

/** Query key prefix of every returns read; a change invalidates it whole. */
export const RETURNS_QUERY_KEY = ['returns'] as const;
export const SEARCH_DEBOUNCE_MS = 300;
/** The most products the product filter offers for a search. */
export const PRODUCT_MATCHES_LIMIT = 8;

export const PAGE_ID = 'tracking-returns';
export const BLOCK_ID = 'tracking-returns-list';
export const PAGE_TEST_ID = 'returns-page';
export const ROW_TEST_ID = 'returns-row';
export const DIALOG_TEST_ID = 'returns-dialog';
export const SCAN_TEST_ID = 'returns-scan';

/** How long a write may stay unanswered before the screen stops waiting for it and lets go of the dialog. */
export const WRITE_TIMEOUT_MS = 30_000;
