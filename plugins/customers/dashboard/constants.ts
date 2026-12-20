import { COD_ORDER_ROUTES, type PermissionKey } from '@cod/shared';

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
 * The create-order page's address with the buyer's phone. shortcut: P4.S3's create page does not read `phone` yet, so
 * the form opens empty; prefill it there when that page reads its search params.
 */
export const createOrderPathOf = (phone: string): string =>
  `${COD_ORDER_ROUTES.create}?phone=${encodeURIComponent(phone)}`;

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
