import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { Expectation } from './matrix';

/*
 * The orders list's endpoints (plugins/order-ops, P4.S2), spread into `ORDER_OPS_ENDPOINTS`: the list and counts name
 * no id, so the sweep only refuses them on a store the caller may not reach; `cases/order-ops.ts` checks A's list and
 * counts hold A's rows only. The bulk change names B's order in its body: that order alone is refused, as not found,
 * and the world snapshot proves it unchanged.
 */

/** The ids a list endpoint names: the bulk change's order. */
interface OrderTarget {
  readonly orderId: string;
}

/** The order-ops code (plugins/order-ops/domain/constants.ts) a foreign id answers. */
const BULK_FOREIGN: Expectation = { kind: 'each-refused', code: 'order-ops.order-not-found' };

/** The list, counts and bulk routes. */
export const LIST_ROUTES: readonly SweptRoute<OrderTarget>[] = [
  { method: 'GET', route: '/orders', entity: 'cod order', path: () => '/orders' },
  { method: 'GET', route: '/orders/counts', entity: 'cod order', path: () => '/orders/counts' },
  {
    method: 'POST',
    route: '/orders/bulk',
    entity: 'cod order',
    path: () => '/orders/bulk',
    body: (t) => ({ ids: [t.orderId], status: 'confirmed' }),
    foreign: BULK_FOREIGN,
  },
];

/** The list, counts and bulk operations. */
export const LIST_OPERATIONS: readonly SweptOperation<OrderTarget>[] = [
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
  {
    name: 'bulkSetCodOrderStatus',
    entity: 'cod order',
    document:
      'mutation ($ids: [String!]!) { bulkSetCodOrderStatus(input: { ids: $ids, status: "confirmed" }) { id ok code } }',
    variables: (t) => ({ ids: [t.orderId] }),
    foreign: BULK_FOREIGN,
  },
];
