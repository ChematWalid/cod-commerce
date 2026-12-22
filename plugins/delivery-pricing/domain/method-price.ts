import { MONEY_MAX_DZD, type QuotePriceSource } from '@cod/shared';
import type { CommuneRateRow, WilayaRateRow } from './fee-group';

/** How the parcel reaches the buyer: to the door or to a carrier's stop desk. */
export type DeliveryMethod = 'home' | 'desk';

/** Whether a stored value is a whole number between 0 and `max`, as the group's input schema accepts it. */
export const isBoundedInt = (value: number, max: number): boolean =>
  Number.isSafeInteger(value) && value >= 0 && value <= max;

/**
 * Whether an amount is a whole DZD between 0 and `MONEY_MAX_DZD`, so the quote can charge it. A stored price is
 * checked too: the price columns have no `CHECK (>= 0)` and a carrier sync writes the bases (D3125), so a negative row
 * must never lower an order, and the storefront must not offer a mode the quote refuses (#294).
 */
export const isQuotablePrice = (value: number): boolean => isBoundedInt(value, MONEY_MAX_DZD);

type PriceRow = Pick<CommuneRateRow, 'baseHome' | 'baseDesk' | 'overrideHome' | 'overrideDesk'>;

const overrideOf = (row: PriceRow | null, method: DeliveryMethod): number | null =>
  (method === 'home' ? row?.overrideHome : row?.overrideDesk) ?? null;

const baseOf = (row: PriceRow | null, method: DeliveryMethod): number | null =>
  (method === 'home' ? row?.baseHome : row?.baseDesk) ?? null;

/**
 * The commune's own price of the method: the merchant's, else the carrier's unless the merchant's wilaya price beats it
 * (issue 359); `null` when the buyer there pays the wilaya's.
 */
export function communePriceOf(
  communeRate: CommuneRateRow | null,
  wilaya: WilayaRateRow | null,
  method: DeliveryMethod,
): number | null {
  const base = overrideOf(wilaya, method) === null ? baseOf(communeRate, method) : null;
  return overrideOf(communeRate, method) ?? base;
}

/**
 * The method's stored price and its layer. A price the merchant set, for the commune or else the wilaya, beats the
 * carrier's bases (issue 359); with none, the commune base beats the wilaya base (D3125).
 */
export function methodPriceOf(
  wilaya: WilayaRateRow,
  communeRate: CommuneRateRow | null,
  method: DeliveryMethod,
): { readonly price: number; readonly source: QuotePriceSource } {
  const communePrice = communePriceOf(communeRate, wilaya, method);
  if (communePrice !== null) return { price: communePrice, source: 'commune' };
  const wilayaBase = method === 'home' ? wilaya.baseHome : wilaya.baseDesk;
  return { price: overrideOf(wilaya, method) ?? wilayaBase, source: 'wilaya' };
}
