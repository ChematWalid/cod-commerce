import type { DeliveryFeeCommuneRate, DeliveryFeeRate } from '@cod/shared';
import type { CommuneRateRow, WilayaRateRow } from './fee-group';
import { communePriceOf } from './method-price';

/**
 * A wilaya row as the API answers it: the effective price is override ?? base (D3107), and `overridden` means an
 * override is stored, never "price ≠ base" (D3125).
 */
export const wilayaRateView = (row: WilayaRateRow): DeliveryFeeRate => ({
  provinceCode: row.provinceCode,
  homePrice: row.overrideHome ?? row.baseHome,
  deskPrice: row.overrideDesk ?? row.baseDesk,
  baseHomePrice: row.baseHome,
  baseDeskPrice: row.baseDesk,
  deliveryEnabled: row.deliveryEnabled,
  deskEnabled: row.deskEnabled,
  overridden: row.overrideHome !== null || row.overrideDesk !== null,
});

/**
 * The commune base an editor compares the price with, `null` when an override equal to its own base decides: the
 * commune's would read as inherited, and the wilaya's as not set (issue 359).
 */
const shownBaseOf = (
  base: number | null,
  override: number | null,
  wilayaBase: number | null,
  wilayaOverride: number | null,
): number | null => {
  if (override !== null) return override === base ? null : base;
  return wilayaOverride !== null && wilayaOverride === wilayaBase ? null : base;
};

/**
 * A commune row as the API answers it beside its `wilaya` row (`null` when the group holds none): a `null` price or
 * switch means the wilaya's (D3125), also where the merchant's wilaya price beats the carrier's commune price.
 */
export const communeRateView = (row: CommuneRateRow, wilaya: WilayaRateRow | null): DeliveryFeeCommuneRate => ({
  codeOns: row.codeOns,
  provinceCode: row.provinceCode,
  homePrice: communePriceOf(row, wilaya, 'home'),
  deskPrice: communePriceOf(row, wilaya, 'desk'),
  baseHomePrice: shownBaseOf(row.baseHome, row.overrideHome, wilaya?.baseHome ?? null, wilaya?.overrideHome ?? null),
  baseDeskPrice: shownBaseOf(row.baseDesk, row.overrideDesk, wilaya?.baseDesk ?? null, wilaya?.overrideDesk ?? null),
  deliveryEnabled: row.deliveryEnabled,
  deskEnabled: row.deskEnabled,
  overridden: row.overrideHome !== null || row.overrideDesk !== null,
});
