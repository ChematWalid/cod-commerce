import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { OrderOpsTarget } from './order-ops-rows';

/**
 * The agent upsell endpoints (P4.S3 Task 7): both name the victim's order, so another business's is 404 before any
 * offer is read or any cart is priced; neither writes.
 */

const ORDER_NOT_FOUND = 'order-ops.order-not-found';
const ORDER_ENTITY = 'cod order';
const CART = { lines: [{ variantId: '1', quantity: 2 }] };

type Route = SweptRoute<OrderOpsTarget>;
type Operation = SweptOperation<OrderOpsTarget>;

const notFound = { kind: 'status', status: 404, code: ORDER_NOT_FOUND } as const;

export const UPSELL_ROUTES: readonly Route[] = [
  {
    method: 'GET',
    route: '/orders/:id/offer-options',
    entity: ORDER_ENTITY,
    path: (t) => `/orders/${t.orderId}/offer-options`,
    foreign: notFound,
  },
  {
    method: 'POST',
    route: '/orders/:id/reprice-preview',
    entity: ORDER_ENTITY,
    path: (t) => `/orders/${t.orderId}/reprice-preview`,
    body: () => ({ cart: CART }),
    foreign: notFound,
  },
];

export const UPSELL_OPERATIONS: readonly Operation[] = [
  {
    name: 'codOrderOfferOptions',
    entity: ORDER_ENTITY,
    document: 'query ($id: String!) { codOrderOfferOptions(id: $id) { now { total } } }',
    variables: (t) => ({ id: t.orderId }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
  {
    name: 'codOrderRepricePreview',
    entity: ORDER_ENTITY,
    document:
      'query ($id: String!, $cart: CodOrderCartInput!) { codOrderRepricePreview(id: $id, cart: $cart) { after { total } } }',
    variables: (t) => ({ id: t.orderId, cart: CART }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
];
