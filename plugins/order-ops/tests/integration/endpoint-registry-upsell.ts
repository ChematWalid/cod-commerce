import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';

/** The agent upsell handlers (P4.S3 Task 7), apart so the registry files stay in size; both read with `orders.view`. */

/** The ids an entry names (the registry's `TargetIds`, kept apart so this file imports nothing of the registry). */
interface Ids {
  readonly orderId: string;
}

/** A valid re-price body: one line of any variant (another business's order is 404 before pricing). */
export const REPRICE_BODY = { cart: { lines: [{ variantId: '1', quantity: 2 }] } } as const;

const onOrder = { access: 'orders.view', foreign: 'not-found', notFound: C.ORDER_NOT_FOUND } as const;

export const UPSELL_ROUTES = [
  {
    ...onOrder,
    method: 'GET',
    route: '/orders/:id/offer-options',
    url: (ids: Ids) => `/orders/${ids.orderId}/offer-options`,
  },
  {
    ...onOrder,
    method: 'POST',
    route: '/orders/:id/reprice-preview',
    url: (ids: Ids) => `/orders/${ids.orderId}/reprice-preview`,
    body: () => REPRICE_BODY,
  },
] as const;

export const UPSELL_OPERATIONS = [
  {
    ...onOrder,
    operation: 'codOrderOfferOptions',
    document:
      'query ($id: String!) { codOrderOfferOptions(id: $id) { now { total } options { quantity total delta } } }',
    variables: (ids: Ids) => ({ id: ids.orderId }),
  },
  {
    ...onOrder,
    operation: 'codOrderRepricePreview',
    document:
      'query ($id: String!, $cart: CodOrderCartInput!) { codOrderRepricePreview(id: $id, cart: $cart) { after { total } } }',
    variables: (ids: Ids) => ({ id: ids.orderId, cart: REPRICE_BODY.cart }),
  },
] as const;
