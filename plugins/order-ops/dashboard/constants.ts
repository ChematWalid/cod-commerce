import type { PermissionKey } from '@cod/shared';

/** Reading the settings needs `orders.view`, changing them `store.settings.edit` (D4113); the server checks both. */
export const EDIT_SETTINGS_KEY: PermissionKey = 'store.settings.edit';

/** Query key prefixes; each adds the store the request goes through (`StoreScope`). */
export const CUSTOM_STATUSES_QUERY_KEY = ['order-ops', 'custom-statuses'] as const;
export const CANCEL_REASONS_QUERY_KEY = ['order-ops', 'cancel-reasons'] as const;
export const ORDER_SETTINGS_QUERY_KEY = ['order-ops', 'settings'] as const;

/** The `Page` id of Settings → Status customization, so later sessions can add blocks to it. */
export const STATUS_SETTINGS_PAGE_ID = 'order-ops-status-settings';

/** `data-testid`s the browser spec and the evidence script look for. */
export const STATUS_SETTINGS_TEST_ID = 'order-ops-status-settings';
export const STATUS_LIST_TEST_ID = 'order-ops-status-list';
export const STATUS_ROW_TEST_ID = 'order-ops-status-row';
export const STATUS_EMPTY_TEST_ID = 'order-ops-status-empty';
export const ADD_STATUS_TEST_ID = 'order-ops-status-add';
export const STATUS_DIALOG_TEST_ID = 'order-ops-status-dialog';
export const LABEL_STATUSES_TEST_ID = 'order-ops-use-label-statuses';
export const REASON_LIST_TEST_ID = 'order-ops-reason-list';
export const REASON_ROW_TEST_ID = 'order-ops-reason-row';
export const ADD_REASON_TEST_ID = 'order-ops-reason-add';
export const REASON_DIALOG_TEST_ID = 'order-ops-reason-dialog';
export const SEED_REASONS_TEST_ID = 'order-ops-reason-seed';
export const REQUIRE_REASON_TEST_ID = 'order-ops-require-reason';
export const DIALOG_SAVE_TEST_ID = 'order-ops-dialog-save';
