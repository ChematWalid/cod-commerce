import type { PermissionKey } from '@cod/shared';

/** What the page reads of the caller's grant to show or hide controls; the server checks every call again (D4703). */
export const MANAGE_CUSTOMERS_KEY: PermissionKey = 'orders.customers.manage';
export const SPAM_MANAGE_KEY: PermissionKey = 'orders.spam.manage';

/** Query key prefix of every customers read; a write invalidates it whole. */
export const CUSTOMERS_QUERY_KEY = ['customers'] as const;

/** The list's account-level path (the shell leaf `orders.customers`) and the detail route below it. */
export const CUSTOMERS_PATH = '/cod-orders/customers';
export const CUSTOMER_DETAIL_ROUTE = `${CUSTOMERS_PATH}/$customerId`;
export const customerPathOf = (id: string): string => `${CUSTOMERS_PATH}/${id}`;

/**
 * The create-order page's address with the buyer's phone filled in. shortcut: P4.S3's route constant is not on this
 * branch yet, so this documented path stands in; swap it for the constant when S3 is merged.
 */
export const createOrderPathOf = (phone: string): string => `/cod-orders/create?phone=${encodeURIComponent(phone)}`;

/** Page ids and test ids for the browser tests and the evidence script. */
export const LIST_PAGE_ID = 'customers-list-page';
export const LIST_BLOCK_ID = 'customers-list';
export const DETAIL_PAGE_ID = 'customer-detail-page';
export const DETAIL_BLOCK_ID = 'customer-detail';
export const LIST_TEST_ID = 'customers-list';
export const EMPTY_TEST_ID = 'customers-empty';
export const BLOCK_DIALOG_TEST_ID = 'customer-block-dialog';
export const BLOCK_RESULT_TEST_ID = 'customer-block-result';

/** The stock checkbox is 16-18 px: this class brings it to the 24 px WCAG 2.2 target (2.5.8). */
export const CHECKBOX_TARGET = 'size-6';
