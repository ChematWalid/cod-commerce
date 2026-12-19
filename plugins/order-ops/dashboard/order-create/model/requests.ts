import { MANUAL_SHIPPING_SOURCE } from '../constants';
import { clientOf, itemsOf, type OrderForm, shippingOverrideOf } from './form';

/** What the quote and a create take: the store, the buyer and the cart. A create adds `expectedTotal`. */
export const placementOf = (storeId: string, form: OrderForm) => ({
  storeId,
  orderClient: clientOf(form),
  orderItems: itemsOf(form),
});

/** `POST /orders/:id/duplicate`'s body: the buyer and the cart, placed at the server's calculated total. */
export const duplicateBodyOf = (form: OrderForm) => ({ orderClient: clientOf(form), orderItems: itemsOf(form) });

/**
 * An edit's body. A typed delivery price goes only when the server lists the caller as allowed to type one, and
 * names its source so it can never pass as the store's quote.
 */
export function editBodyOf(form: OrderForm, expectedTotal: number, mayTypeShipping: boolean) {
  const typed = shippingOverrideOf(form);
  const manual = mayTypeShipping && typeof typed === 'number';
  return {
    lines: itemsOf(form),
    client: clientOf(form),
    expectedTotal,
    ...(manual ? { shippingPrice: typed, shippingPriceSource: MANUAL_SHIPPING_SOURCE } : {}),
  };
}

/** Whether `form` differs from the one the page opened with; an unchanged edit has nothing to save. */
export const differs = (initial: OrderForm, form: OrderForm): boolean =>
  JSON.stringify(initial) !== JSON.stringify(form);
