/** The dashboard's order pages (TanStack path syntax); P4.S2's list links the same paths. */
export const COD_ORDER_ROUTES = {
  detail: '/cod-orders/$orderId',
  create: '/cod-orders/create',
  edit: '/cod-orders/$orderId/edit',
} as const;
