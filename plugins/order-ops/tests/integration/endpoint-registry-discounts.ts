import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import type { OperationEntry, RouteEntry } from './endpoint-registry';

/** The manual discount and delivery option handlers (P4.S3 Task 6), apart so the registry file stays in size. */

/** A valid manual discount body; it names no id. */
export const DISCOUNT_BODY = { amount: 100, note: 'Sweep' } as const;
/** A discount id no order holds: another business's order is 404 before it is read. */
const SOME_DISCOUNT_ID = '1';

const onOrder = (method: RouteEntry['method'], route: string, access: RouteEntry['access'], url: RouteEntry['url']) =>
  ({ method, route, access, foreign: 'not-found', notFound: C.ORDER_NOT_FOUND, url }) as const;

export const DISCOUNT_ROUTES: readonly RouteEntry[] = [
  {
    ...onOrder('POST', '/orders/:id/discounts', 'orders.discount', (ids) => `/orders/${ids.orderId}/discounts`),
    body: () => DISCOUNT_BODY,
  },
  onOrder(
    'DELETE',
    '/orders/:id/discounts/:discountId',
    'orders.discount',
    (ids) => `/orders/${ids.orderId}/discounts/${SOME_DISCOUNT_ID}`,
  ),
  onOrder(
    'GET',
    '/orders/:id/shipping-quote',
    'orders.edit',
    (ids) => `/orders/${ids.orderId}/shipping-quote?provinceCode=16&stopdesk=false`,
  ),
  {
    method: 'GET',
    route: '/orders/stopdesk-options',
    access: 'orders.view',
    foreign: 'own-only',
    url: () => '/orders/stopdesk-options?provinceCode=16',
  },
];

export const DISCOUNT_OPERATIONS: readonly OperationEntry[] = [
  {
    operation: 'addCodOrderDiscount',
    access: 'orders.discount',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'mutation ($id: String!, $input: CodOrderManualDiscountInput!) { addCodOrderDiscount(id: $id, input: $input) { totals { total } } }',
    variables: (ids) => ({ id: ids.orderId, input: DISCOUNT_BODY }),
  },
  {
    operation: 'removeCodOrderDiscount',
    access: 'orders.discount',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'mutation ($id: String!, $discountId: String!) { removeCodOrderDiscount(id: $id, discountId: $discountId) { total } }',
    variables: (ids) => ({ id: ids.orderId, discountId: SOME_DISCOUNT_ID }),
  },
  {
    operation: 'codOrderShippingQuote',
    access: 'orders.edit',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'query ($id: String!, $input: CodOrderShippingQuoteInput!) { codOrderShippingQuote(id: $id, input: $input) { price source resolved } }',
    variables: (ids) => ({ id: ids.orderId, input: { provinceCode: '16', stopdesk: false } }),
  },
  {
    operation: 'codOrderStopdeskOptions',
    access: 'orders.view',
    foreign: 'own-only',
    document: 'query { codOrderStopdeskOptions(provinceCode: "16") { codeOns } }',
    variables: () => ({}),
  },
];
