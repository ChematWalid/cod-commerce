import type { PermissionKey } from '@cod/shared';

/** What the tab reads of the caller's grant to show or hide controls; the server checks every call again. */
export const CONNECT_KEY: PermissionKey = 'delivery.carriers.connect';
export const EDIT_KEY: PermissionKey = 'delivery.carriers.edit';
export const DELETE_KEY: PermissionKey = 'delivery.carriers.delete';
export const DISPATCH_KEY: PermissionKey = 'orders.dispatch';
export const SETTLE_DOUBT_KEY: PermissionKey = 'orders.parcels.settle-doubt';

/** Query key prefix of every carriers read; a write invalidates it whole. */
export const CARRIERS_QUERY_KEY = ['carriers'] as const;

/** The order page's parcel read, which a dispatch makes stale. */
export const PARCEL_QUERY_KEY = ['carriers', 'parcel'] as const;

/** How often the list is read again while prices are being updated. */
export const PRICES_POLL_MS = 15_000;

/** Test ids for the browser tests and the evidence script. */
export const ACCOUNTS_TEST_ID = 'carriers-accounts';
export const ACCOUNT_TEST_ID = 'carriers-account';
export const ADD_ACCOUNT_TEST_ID = 'carriers-add';
export const CATALOGUE_TEST_ID = 'carriers-catalogue';
export const ACCOUNT_FORM_TEST_ID = 'carriers-account-form';
export const DISPATCH_DIALOG_TEST_ID = 'carriers-dispatch';
export const SHIPMENT_TEST_ID = 'carriers-shipment';
export const DOUBT_TEST_ID = 'carriers-parcel-doubt';
export const CANCEL_QUESTION_TEST_ID = 'carriers-cancel-question';
export const CANCEL_NEVER_SENT_TEST_ID = 'carriers-cancel-never-sent';
export const UNFOLLOWED_TEST_ID = 'carriers-unfollowed-parcel';
export const BY_HAND_GOODS_TEST_ID = 'carriers-by-hand-goods';
export const BY_HAND_COUNTED_TEST_ID = 'carriers-by-hand-counted';
