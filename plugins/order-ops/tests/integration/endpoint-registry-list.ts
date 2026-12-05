/*
 * The orders list's handlers (P4.S2), spread into the endpoint registry: they name no id and only ever read the
 * caller's own business, within the stores it may reach (D3446). The bulk change names ids in its body and answers a
 * foreign one per order (`ok: false`, 200), so it is `own-only` here; `order-bulk-api.int.test.ts` covers that refusal.
 * Typed where they are spread (no import cycle).
 */

const VIEW = 'orders.view';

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
] as const;
