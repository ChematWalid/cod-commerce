import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { Expectation } from './matrix';

/*
 * The orders list's endpoints (plugins/order-ops, P4.S2), spread into `ORDER_OPS_ENDPOINTS`: the list and counts name
 * no id, so the sweep only refuses them on a store the caller may not reach; `cases/order-ops.ts` checks A's list and
 * counts hold A's rows only. The bulk change names B's order in its body: that order alone is refused, as not found,
 * and the world snapshot proves it unchanged. An export names a store: B's, or A's first store on A's second store's
 * token, is refused like the list refuses a store; B's export id is not found.
 */

/** The ids a list endpoint names: the bulk change's order, the export's store. */
interface OrderTarget {
  readonly orderId: string;
  readonly storeId: string;
  readonly exportId: string;
}

/** The order-ops code (plugins/order-ops/domain/constants.ts) a foreign id answers. */
const BULK_FOREIGN: Expectation = { kind: 'each-refused', code: 'order-ops.order-not-found' };
/** The code an export of a store out of the caller's `orders.view-all` reach answers (403 over REST). */
const STORE_REFUSED = 'order-ops.list-store-refused';
const EXPORT_BODY = { scope: 'all', template: 'everything', format: 'csv' } as const;
/** The code an export of another business or store answers (404 over REST). */
const EXPORT_NOT_FOUND = 'order-ops.export-not-found';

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
  {
    method: 'POST',
    route: '/orders/export',
    entity: 'cod order',
    path: () => '/orders/export',
    body: (t) => ({ ...EXPORT_BODY, storeId: t.storeId }),
    foreign: { kind: 'status', status: 403, code: STORE_REFUSED },
  },
  {
    method: 'GET',
    route: '/orders/exports/:id',
    entity: 'cod order',
    path: (t) => `/orders/exports/${t.exportId}`,
    foreign: { kind: 'status', status: 404, code: EXPORT_NOT_FOUND },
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
  {
    name: 'startCodOrderExport',
    entity: 'cod order',
    document: 'mutation ($input: JSON!) { startCodOrderExport(input: $input) { id status downloadUrl } }',
    variables: (t) => ({ input: { ...EXPORT_BODY, storeId: t.storeId } }),
    foreign: { kind: 'code', code: STORE_REFUSED },
  },
  {
    name: 'codOrderExport',
    entity: 'cod order',
    document: 'query ($id: String!) { codOrderExport(id: $id) { id status downloadUrl } }',
    variables: (t) => ({ id: t.exportId }),
    foreign: { kind: 'code', code: EXPORT_NOT_FOUND },
  },
];
