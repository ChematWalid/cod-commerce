import type { PermissionKey } from '@cod/shared';

/** What shows or hides a control; the server checks every call again. */
export const VIEW_ALL_KEY: PermissionKey = 'tracking.view-all';
/** The deliveries export needs it too: its rows are whole orders. */
export const ORDERS_VIEW_ALL_KEY: PermissionKey = 'orders.view-all';
export const UPDATE_KEY: PermissionKey = 'tracking.update';
export const DISPATCH_KEY: PermissionKey = 'orders.dispatch';
export const PRINT_KEY: PermissionKey = 'orders.print-labels';

/** Query key prefix of every tracking read; a change invalidates it whole. */
export const TRACKING_QUERY_KEY = ['tracking'] as const;

/** The first asks about a file being made: one label is ready in well under a second. */
export const QUICK_POLL_MS = 300;
export const QUICK_POLLS = 6;
/** How often an open request to a carrier is asked about, and how long typing is held before searching. */
export const POLL_MS = 1500;
export const SEARCH_DEBOUNCE_MS = 300;

export const PAGE_ID = 'tracking-shipments';
export const BLOCK_ID = 'tracking-shipments-list';
export const PAGE_TEST_ID = 'tracking-page';
export const ROW_TEST_ID = 'tracking-row';
export const BULK_BAR_TEST_ID = 'tracking-bulk-bar';
export const DRAWER_TEST_ID = 'tracking-drawer';
export const RESULTS_TEST_ID = 'tracking-results';
export const MORE_FILTERS_TEST_ID = 'tracking-more-filters';
export const FILTER_PANEL_TEST_ID = 'tracking-filter-panel';
