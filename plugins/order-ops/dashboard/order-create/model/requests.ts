import type { PickedUnits } from '../../order-detail/model/line-picks';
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

/** What an exchange is priced from: the new order, and which units of the first one come back. */
export const exchangeQuoteBodyOf = (form: OrderForm, returned: readonly PickedUnits[]) => ({
  ...duplicateBodyOf(form),
  returned,
});

/** The POST carries the quoted total and credit, so the server refuses amounts the agent did not see. */
export const exchangeBodyOf = (
  form: OrderForm,
  returned: readonly PickedUnits[],
  quoted: { readonly total: number; readonly credit: number },
) => ({ ...exchangeQuoteBodyOf(form, returned), total: quoted.total, credit: quoted.credit });

export interface EditRights {
  readonly mayTypeShipping: boolean;
  readonly mayEditDetails: boolean;
  readonly mayEditItems: boolean;
}

export function editBodyOf(form: OrderForm, expectedTotal: number, rights: EditRights) {
  const typed = shippingOverrideOf(form);
  const manual = rights.mayTypeShipping && typeof typed === 'number';
  return {
    ...(rights.mayEditItems ? { lines: itemsOf(form) } : {}),
    ...(rights.mayEditDetails ? { client: clientOf(form) } : {}),
    expectedTotal,
    ...(manual ? { shippingPrice: typed, shippingPriceSource: MANUAL_SHIPPING_SOURCE } : {}),
  };
}

const sentOf = (form: OrderForm): string =>
  JSON.stringify([clientOf(form), itemsOf(form), form.shippingOverride.trim()]);

/** Whether `form` asks for something else than the one the page opened with. */
export const differs = (initial: OrderForm, form: OrderForm): boolean => sentOf(initial) !== sentOf(form);
