/*
 * The orders list's handlers (P4.S2), spread into the endpoint registry: they name no id and only ever read the
 * caller's own business, within the stores it may reach (D3446). Typed where they are spread (no import cycle).
 */

const VIEW = 'orders.view';

/** The list and counts routes. */
export const LIST_ROUTES = [
  { method: 'GET', route: '/orders', access: VIEW, foreign: 'own-only', url: () => '/orders' },
  { method: 'GET', route: '/orders/counts', access: VIEW, foreign: 'own-only', url: () => '/orders/counts' },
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
] as const;
