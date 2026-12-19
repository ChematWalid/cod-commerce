import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { OrderOpsTarget } from './order-ops-rows';

/**
 * The manual discount and delivery option endpoints (P4.S3 Task 6): each order route names the victim's order (and its
 * own discount), so another business's is 404 before any row or price is touched; the stop desks name no row.
 */

const ORDER_NOT_FOUND = 'order-ops.order-not-found';
const DISCOUNT_ENTITY = 'order manual discount';
const ORDER_ENTITY = 'cod order';
/** Any total: another business's order is 404 before its total is compared. */
const SEEN_TOTAL = 3_100;
const DISCOUNT_BODY = { amount: 100, note: 'Sweep', expectedTotal: SEEN_TOTAL };
const PLACE = { provinceCode: '16', stopdesk: false };

type Route = SweptRoute<OrderOpsTarget>;
type Operation = SweptOperation<OrderOpsTarget>;

const notFound = { kind: 'status', status: 404, code: ORDER_NOT_FOUND } as const;

export const DISCOUNT_ROUTES: readonly Route[] = [
  {
    method: 'POST',
    route: '/orders/:id/discounts',
    entity: DISCOUNT_ENTITY,
    path: (t) => `/orders/${t.orderId}/discounts`,
    body: () => DISCOUNT_BODY,
    foreign: notFound,
  },
  {
    method: 'DELETE',
    route: '/orders/:id/discounts/:discountId',
    entity: DISCOUNT_ENTITY,
    path: (t) => `/orders/${t.orderId}/discounts/${t.discountId}?expectedTotal=${String(SEEN_TOTAL)}`,
    foreign: notFound,
  },
  {
    method: 'GET',
    route: '/orders/:id/shipping-quote',
    entity: ORDER_ENTITY,
    path: (t) => `/orders/${t.orderId}/shipping-quote?provinceCode=16&stopdesk=false`,
    foreign: notFound,
  },
  {
    method: 'GET',
    route: '/orders/stopdesk-options',
    entity: ORDER_ENTITY,
    path: () => '/orders/stopdesk-options?provinceCode=16',
  },
];

export const DISCOUNT_OPERATIONS: readonly Operation[] = [
  {
    name: 'addCodOrderDiscount',
    entity: DISCOUNT_ENTITY,
    document:
      'mutation ($id: String!, $input: CodOrderManualDiscountInput!) { addCodOrderDiscount(id: $id, input: $input) { totals { total } } }',
    variables: (t) => ({ id: t.orderId, input: DISCOUNT_BODY }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
  {
    name: 'removeCodOrderDiscount',
    entity: DISCOUNT_ENTITY,
    document:
      'mutation ($id: String!, $discountId: String!, $expectedTotal: Int!) { removeCodOrderDiscount(id: $id, discountId: $discountId, expectedTotal: $expectedTotal) { total } }',
    variables: (t) => ({ id: t.orderId, discountId: t.discountId, expectedTotal: SEEN_TOTAL }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
  {
    name: 'codOrderShippingQuote',
    entity: ORDER_ENTITY,
    document:
      'query ($id: String!, $input: CodOrderShippingQuoteInput!) { codOrderShippingQuote(id: $id, input: $input) { price } }',
    variables: (t) => ({ id: t.orderId, input: PLACE }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
  {
    name: 'codOrderStopdeskOptions',
    entity: ORDER_ENTITY,
    document: 'query { codOrderStopdeskOptions(provinceCode: "16") { codeOns } }',
    variables: () => ({}),
  },
];
