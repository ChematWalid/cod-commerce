/** The dashboard's order pages (TanStack path syntax); P4.S2's list links the same paths. */
export const COD_ORDER_ROUTES = {
  detail: '/cod-orders/$orderId',
  create: '/cod-orders/create',
  edit: '/cod-orders/$orderId/edit',
} as const;

/** Added to a link to the order page, it opens the question of what the buyer kept or paid. */
export const ASK_KEPT_SEARCH = { ask: 'kept' } as const;

/** The `data-testid` that marks the order page as rendered, for the browser tests and the evidence script. */
export const ORDER_DETAIL_TEST_ID = 'order-detail-page';

/** The `data-testid`s that mark the create and edit order pages as rendered. */
export const ORDER_CREATE_TEST_ID = 'order-create-page';
export const ORDER_EDIT_TEST_ID = 'order-edit-page';
