import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import type { PermissionKey } from '@cod/shared';

/** The manual discount and delivery option handlers (P4.S3 Task 6), apart so the registry file stays in size. */

/** A valid manual discount body; it names no id. */
export const DISCOUNT_BODY = { amount: 100, note: 'Sweep' } as const;
/** The ids an entry names (the registry's `TargetIds`, kept apart so this file imports nothing of the registry). */
interface Ids {
  readonly orderId: string;
}
type Method = 'GET' | 'POST' | 'DELETE';
type Url = (ids: Ids) => string;

/** A discount id no order holds: another business's order is 404 before it is read. */
const SOME_DISCOUNT_ID = '1';

const onOrder = (method: Method, route: string, access: PermissionKey, url: Url) =>
  ({ method, route, access, foreign: 'not-found', notFound: C.ORDER_NOT_FOUND, url }) as const;

export const DISCOUNT_ROUTES = [
  {
    ...onOrder('POST', '/orders/:id/discounts', 'orders.discount', (ids: Ids) => `/orders/${ids.orderId}/discounts`),
    body: () => DISCOUNT_BODY,
  },
  onOrder(
    'DELETE',
    '/orders/:id/discounts/:discountId',
    'orders.discount',
    (ids: Ids) => `/orders/${ids.orderId}/discounts/${SOME_DISCOUNT_ID}`,
  ),
  onOrder(
    'GET',
    '/orders/:id/shipping-quote',
    'orders.edit',
    (ids: Ids) => `/orders/${ids.orderId}/shipping-quote?provinceCode=16&stopdesk=false`,
  ),
  {
    method: 'GET',
    route: '/orders/stopdesk-options',
    access: 'orders.view',
    foreign: 'own-only',
    url: () => '/orders/stopdesk-options?provinceCode=16',
  },
] as const;

export const DISCOUNT_OPERATIONS = [
  {
    operation: 'addCodOrderDiscount',
    access: 'orders.discount',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'mutation ($id: String!, $input: CodOrderManualDiscountInput!) { addCodOrderDiscount(id: $id, input: $input) { totals { total } } }',
    variables: (ids: Ids) => ({ id: ids.orderId, input: DISCOUNT_BODY }),
  },
  {
    operation: 'removeCodOrderDiscount',
    access: 'orders.discount',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'mutation ($id: String!, $discountId: String!) { removeCodOrderDiscount(id: $id, discountId: $discountId) { total } }',
    variables: (ids: Ids) => ({ id: ids.orderId, discountId: SOME_DISCOUNT_ID }),
  },
  {
    operation: 'codOrderShippingQuote',
    access: 'orders.edit',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'query ($id: String!, $input: CodOrderShippingQuoteInput!) { codOrderShippingQuote(id: $id, input: $input) { price source resolved } }',
    variables: (ids: Ids) => ({ id: ids.orderId, input: { provinceCode: '16', stopdesk: false } }),
  },
  {
    operation: 'codOrderStopdeskOptions',
    access: 'orders.view',
    foreign: 'own-only',
    document: 'query { codOrderStopdeskOptions(provinceCode: "16") { codeOns } }',
    variables: () => ({}),
  },
] as const;
