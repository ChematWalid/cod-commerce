import { MANUAL_SHIPPING_SOURCE } from '../constants';
import { clientOf, itemsOf, type OrderForm, shippingOverrideOf } from './form';

/** Units of one line of the exchanged order. */
export interface ChosenUnits {
  readonly itemId: string;
  readonly quantity: number;
}

/** What the quote and a create take: the store, the buyer and the cart. A create adds `expectedTotal`. */
export const placementOf = (storeId: string, form: OrderForm) => ({
  storeId,
  orderClient: clientOf(form),
  orderItems: itemsOf(form),
});

/** `POST /orders/:id/duplicate`'s body: the buyer and the cart, placed at the server's calculated total. */
export const duplicateBodyOf = (form: OrderForm) => ({ orderClient: clientOf(form), orderItems: itemsOf(form) });

/** What an exchange is priced from: the new order, and which units of the first one come back. */
export const exchangeQuoteBodyOf = (form: OrderForm, returned: readonly ChosenUnits[]) => ({
  ...duplicateBodyOf(form),
  returned,
});

/** The POST carries the quoted total and credit, so the server refuses amounts the agent did not see. */
export const exchangeBodyOf = (
  form: OrderForm,
  returned: readonly ChosenUnits[],
  quoted: { readonly total: number; readonly credit: number },
) => ({ ...exchangeQuoteBodyOf(form, returned), total: quoted.total, credit: quoted.credit });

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
