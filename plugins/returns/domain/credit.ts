import type { ChosenUnits } from './units';

/** What an order's goods cost: its lines at their price after line offers, and its order-wide discounts and codes. */
export interface PricedGoods {
  readonly items: readonly { readonly id: string; readonly quantity: number; readonly unitPrice: number }[];
  /** Whole DZD; delivery is never part of it. */
  readonly discountTotal: number;
}

const NOTHING = 0n;

const sumOf = (amounts: readonly number[]): bigint => amounts.reduce((sum, amount) => sum + BigInt(amount), NOTHING);

/**
 * What the buyer really paid for the `returned` units, whole DZD (D5307, D5319): their price after line offers, less
 * their share by price of the order-wide discounts. Rounded down once, on the sum, so parts never credit more than the
 * whole; everything gives the exact amount. Goods worth 0 give 0.
 */
export function exchangeCreditOf({ items, discountTotal }: PricedGoods, returned: readonly ChosenUnits[]): number {
  const goods = sumOf(items.map(({ quantity, unitPrice }) => quantity * unitPrice));
  const paid = goods - BigInt(discountTotal);
  if (goods <= NOTHING || paid <= NOTHING) return 0;
  const chosen = sumOf(
    returned.map(({ itemId, quantity }) => quantity * (items.find(({ id }) => id === itemId)?.unitPrice ?? 0)),
  );
  return Number((chosen * paid) / goods);
}
