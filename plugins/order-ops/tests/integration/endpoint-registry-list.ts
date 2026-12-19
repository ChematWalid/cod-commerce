/*
 * The orders list's handlers (P4.S2), spread into the endpoint registry: they name no id and only ever read the
 * caller's own business, within the stores it may reach (D3446). The bulk change names ids in its body and answers a
 * foreign one per order (`ok: false`, 200), so it is `own-only` here; `order-bulk-api.int.test.ts` covers that refusal.
 * Typed where they are spread (no import cycle).
 */

const VIEW = 'orders.view';
/** The code an unknown or foreign export id answers (plugins/order-ops/domain/constants.ts). */
const EXPORT_NOT_FOUND = 'order-ops.export-not-found';

/** The list and counts routes. */
export const LIST_ROUTES = [
  { method: 'GET', route: '/orders', access: VIEW, foreign: 'own-only', url: () => '/orders' },
  { method: 'GET', route: '/orders/counts', access: VIEW, foreign: 'own-only', url: () => '/orders/counts' },
  {
    method: 'POST',
    route: '/orders/bulk',
    access: VIEW,
    foreign: 'own-only',
    url: () => '/orders/bulk',
    body: (ids: { readonly orderId: string }) => ({ ids: [ids.orderId], status: 'confirmed' }),
  },
  // Names a store, not a row: another business's store is refused like the list's (403), in the matrix's cells.
  {
    method: 'POST',
    route: '/orders/export',
    access: VIEW,
    foreign: 'own-only',
    url: () => '/orders/export',
    body: () => ({ scope: 'all', template: 'everything', format: 'csv' }),
  },
  // Any id that is not one of the caller's whole stores' exports is not found; the sweep names B's order id.
  {
    method: 'GET',
    route: '/orders/exports/:id',
    access: VIEW,
    foreign: 'not-found',
    notFound: EXPORT_NOT_FOUND,
    url: (ids: { readonly orderId: string }) => `/orders/exports/${ids.orderId}`,
  },
] as const;

/** The list and counts operations. */
export const LIST_OPERATIONS = [
  {
    operation: 'codOrderList',
    access: VIEW,
    foreign: 'own-only',
    document: 'query { codOrderList(query: {}) { items { id } pageInfo { hasNextPage } totalCount { count } } }',
    variables: () => ({}),
  },
  {
    operation: 'codOrderCounts',
    access: VIEW,
    foreign: 'own-only',
    document: 'query { codOrderCounts(query: {}) { tab count capped } }',
    variables: () => ({}),
  },
  {
    operation: 'bulkSetCodOrderStatus',
    access: VIEW,
    foreign: 'own-only',
    document:
      'mutation ($ids: [String!]!) { bulkSetCodOrderStatus(input: { ids: $ids, status: "confirmed" }) { id ok code } }',
    variables: (ids: { readonly orderId: string }) => ({ ids: [ids.orderId] }),
  },
  {
    operation: 'startCodOrderExport',
    access: VIEW,
    foreign: 'own-only',
    document: 'mutation ($input: JSON!) { startCodOrderExport(input: $input) { id status downloadUrl } }',
    variables: () => ({ input: { scope: 'all', template: 'everything', format: 'csv' } }),
  },
  {
    operation: 'codOrderExport',
    access: VIEW,
    foreign: 'not-found',
    notFound: EXPORT_NOT_FOUND,
    document: 'query ($id: String!) { codOrderExport(id: $id) { id status } }',
    variables: (ids: { readonly orderId: string }) => ({ id: ids.orderId }),
  },
] as const;
