import type { SweptOperation, SweptRoute } from './endpoint-sweep';

/*
 * The orders list's endpoints (plugins/order-ops, P4.S2), spread into `ORDER_OPS_ENDPOINTS`: they name no id, so the
 * sweep only refuses them on a store the caller may not reach; `cases/order-ops.ts` checks A's list and counts hold
 * A's rows only.
 */

/** The list and counts routes. */
export const LIST_ROUTES: readonly SweptRoute<unknown>[] = [
  { method: 'GET', route: '/orders', entity: 'cod order', path: () => '/orders' },
  { method: 'GET', route: '/orders/counts', entity: 'cod order', path: () => '/orders/counts' },
];

/** The list and counts operations. */
export const LIST_OPERATIONS: readonly SweptOperation<unknown>[] = [
  {
    name: 'codOrderList',
    entity: 'cod order',
    document: 'query { codOrderList(query: {}) { items { id } totalCount { count } } }',
    variables: () => ({}),
  },
  {
    name: 'codOrderCounts',
    entity: 'cod order',
    document: 'query { codOrderCounts(query: {}) { tab count capped } }',
    variables: () => ({}),
  },
];
