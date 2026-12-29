import type { PermissionKey } from '@cod/shared';

/** What the filter option sources need; without one the source is not read and its filter falls back or hides (minor 7). */
export const PRODUCTS_VIEW_KEY: PermissionKey = 'catalog.products.view';
export const OFFERS_VIEW_KEY: PermissionKey = 'offers.view';
export const TEAM_VIEW_KEY: PermissionKey = 'team.members.view';

/** The permissions a row action needs on the store (D4117); without one the action is not offered. */
export const CONFIRM_KEY: PermissionKey = 'orders.confirm';
export const CANCEL_KEY: PermissionKey = 'orders.cancel';
export const SCHEDULE_KEY: PermissionKey = 'orders.schedule';
export const EDIT_KEY: PermissionKey = 'orders.edit';
export const ITEMS_EDIT_KEY: PermissionKey = 'orders.items.edit';
export const DISPATCH_KEY: PermissionKey = 'orders.dispatch';
export const SETTLE_DOUBT_KEY: PermissionKey = 'orders.parcels.settle-doubt';
export const STOCK_WARNINGS_KEY: PermissionKey = 'orders.stock-warnings.view';
/** Exporting needs every order of the store, not only the caller's own (D4203, D4209). */
export const VIEW_ALL_KEY: PermissionKey = 'orders.view-all';

/** Reading the settings needs `orders.view`, changing them `store.settings.edit` (D4113); the server checks both. */
export const EDIT_SETTINGS_KEY: PermissionKey = 'store.settings.edit';

/** The prefix every order-ops read shares. */
export const ORDER_OPS_QUERY_KEY = ['order-ops'] as const;
/** Query key prefixes; each adds the store the request goes through (`StoreScope`). */
export const CUSTOM_STATUSES_QUERY_KEY = ['order-ops', 'custom-statuses'] as const;
export const CANCEL_REASONS_QUERY_KEY = ['order-ops', 'cancel-reasons'] as const;
export const ORDER_SETTINGS_QUERY_KEY = ['order-ops', 'settings'] as const;

/** Query key prefixes of the orders list; the list and counts add the store, the geo names are the same for all. */
export const ORDER_LIST_QUERY_KEY = ['order-ops', 'order-list'] as const;
export const ORDER_COUNTS_QUERY_KEY = ['order-ops', 'order-counts'] as const;
export const PROVINCES_QUERY_KEY = ['order-ops', 'provinces'] as const;
/** Query key prefixes of the filter option sources; each adds the store, and some the text asked for. */
export const FILTER_OFFERS_QUERY_KEY = ['order-ops', 'filter-offers'] as const;
export const FILTER_PRODUCTS_QUERY_KEY = ['order-ops', 'filter-products'] as const;
export const EXPORT_QUERY_KEY = ['order-ops', 'order-export'] as const;
export const STORE_CHANNELS_QUERY_KEY = ['order-ops', 'store-channels'] as const;
/** The team and its loads for the assign picker, and the distribution rules an order's panel names. */
export const ASSIGN_MEMBERS_QUERY_KEY = ['order-ops', 'assign-members'] as const;
export const ASSIGN_RULES_QUERY_KEY = ['order-ops', 'assign-rules'] as const;
/** Offers listed in the offer filter, and product matches shown under the product search. */
export const FILTER_OFFERS_LIMIT = 50;
export const FILTER_PRODUCTS_LIMIT = 8;

/** How long typing in the search waits before the list is asked again. */
export const SEARCH_DEBOUNCE_MS = 300;

/** The `Page` and block ids of the orders list, so later sessions can add blocks to it. */
export const ORDERS_PAGE_ID = 'order-ops-orders-list';
export const ORDERS_BLOCK_ID = 'order-ops-orders-list-block';

/** `data-testid`s of the orders list. */
export const ORDERS_LIST_TEST_ID = 'order-ops-orders-list';
export const ORDERS_TABLE_TEST_ID = 'order-ops-orders-table';
export const ORDERS_CARDS_TEST_ID = 'order-ops-orders-cards';
export const ORDERS_EMPTY_TEST_ID = 'order-ops-orders-empty';
export const ORDERS_ERROR_TEST_ID = 'order-ops-orders-error';
export const ORDERS_PREV_TEST_ID = 'order-ops-orders-prev';
export const ORDERS_NEXT_TEST_ID = 'order-ops-orders-next';
export const ORDER_ROW_TEST_ID = 'order-ops-order-row';
export const DATE_PRESET_TEST_ID = 'order-ops-date-preset';
export const MORE_FILTERS_TEST_ID = 'order-ops-more-filters';
export const FILTER_PANEL_TEST_ID = 'order-ops-filter-panel';
export const FILTER_CHIP_TEST_ID = 'order-ops-filter-chip';
export const FILTER_CLEAR_TEST_ID = 'order-ops-filter-clear';
export const ORDER_SELECT_TEST_ID = 'order-ops-order-select';
export const ORDER_SELECT_PAGE_TEST_ID = 'order-ops-order-select-page';
export const BULK_BAR_TEST_ID = 'order-ops-bulk-bar';
export const BULK_STATUS_TEST_ID = 'order-ops-bulk-status';
export const BULK_ASSIGN_TEST_ID = 'order-ops-bulk-assign';
export const ASSIGN_DIALOG_TEST_ID = 'order-ops-assign-dialog';
export const ASSIGN_SUMMARY_TEST_ID = 'order-ops-assign-summary';
export const ASSIGN_MEMBER_LIST_TEST_ID = 'order-ops-assign-members';
export const BULK_DISPATCH_TEST_ID = 'order-ops-bulk-dispatch';
export const BULK_DIALOG_TEST_ID = 'order-ops-bulk-dialog';
export const BULK_STOCK_WARNING_TEST_ID = 'order-ops-bulk-stock-warning';
export const CONFIRM_WARNING_DIALOG_TEST_ID = 'order-ops-confirm-warning';
export const BULK_SUMMARY_TEST_ID = 'order-ops-bulk-summary';
export const EXPORT_BUTTON_TEST_ID = 'order-ops-export';
export const EXPORT_DIALOG_TEST_ID = 'order-ops-export-dialog';
export const EXPORT_DOWNLOAD_TEST_ID = 'order-ops-export-download';
export const ROW_CALL_TEST_ID = 'order-ops-row-call';
export const ROW_CONFIRM_TEST_ID = 'order-ops-row-confirm';
export const ROW_MENU_TEST_ID = 'order-ops-row-menu';
export const CANCEL_ORDER_DIALOG_TEST_ID = 'order-ops-cancel-order-dialog';
export const SCHEDULE_DIALOG_TEST_ID = 'order-ops-schedule-dialog';
export const MERGE_ORDER_DIALOG_TEST_ID = 'order-ops-merge-order-dialog';

/** The `Page` id of Settings → Status customization, so later sessions can add blocks to it. */
export const STATUS_SETTINGS_PAGE_ID = 'order-ops-status-settings';

/** `data-testid`s the browser spec and the evidence script look for. */
export const STATUS_SETTINGS_TEST_ID = 'order-ops-status-settings';
export const STATUS_LIST_TEST_ID = 'order-ops-status-list';
export const STATUS_ROW_TEST_ID = 'order-ops-status-row';
export const STATUS_EMPTY_TEST_ID = 'order-ops-status-empty';
export const ADD_STATUS_TEST_ID = 'order-ops-status-add';
export const STATUS_DIALOG_TEST_ID = 'order-ops-status-dialog';
export const SILENCE_DAYS_TEST_ID = 'order-ops-silence-days';
export const LABEL_STATUSES_TEST_ID = 'order-ops-use-label-statuses';
export const REASON_LIST_TEST_ID = 'order-ops-reason-list';
export const REASON_ROW_TEST_ID = 'order-ops-reason-row';
export const ADD_REASON_TEST_ID = 'order-ops-reason-add';
export const REASON_DIALOG_TEST_ID = 'order-ops-reason-dialog';
export const SEED_REASONS_TEST_ID = 'order-ops-reason-seed';
export const REQUIRE_REASON_TEST_ID = 'order-ops-require-reason';
export const DIALOG_SAVE_TEST_ID = 'order-ops-dialog-save';
