import type { DeliveryFeeCommuneRateInput, DeliveryFeeRateInput, WilayaCode } from '@cod/shared';
import { isEmptyCommuneRow } from './commune-rows';
import { DEFAULT_PRICES } from './default-prices';
import type { CommuneRateRow, WilayaRateRow } from './fee-group';

/**
 * Wilaya level (D3107): a typed price equal to the wilaya base stores no override, unless it is the `stored` override
 * sent back unchanged: the merchant's price stays theirs when a carrier sync makes the base equal to it (issue 359).
 */
export const wilayaOverrideOf = (base: number, typed: number, stored: number | null): number | null =>
  typed === base && typed !== stored ? null : typed;

/**
 * Commune level (D3125): a typed price equal to the commune base stores no override; with no commune base any typed
 * price is one; the `stored` override sent back unchanged stays, as at wilaya level; an empty price (`null`) clears it.
 */
export const communeOverrideOf = (base: number | null, typed: number | null, stored: number | null): number | null =>
  typed === base && typed !== stored ? null : typed;

/**
 * The wilaya rows of a merchant's rates: each wilaya keeps its base (the `stored` row's, or the platform default on a
 * new group, which has no rows) and stores an override by {@link wilayaOverrideOf}. Sync writes bases, never this.
 */
export function wilayaRowsOf(
  rates: readonly DeliveryFeeRateInput[],
  stored: readonly WilayaRateRow[],
): WilayaRateRow[] {
  const byCode = new Map(stored.map((row) => [row.provinceCode, row]));
  return rates.map((rate) => {
    const row = byCode.get(rate.provinceCode);
    const baseHome = row?.baseHome ?? DEFAULT_PRICES[rate.provinceCode].home;
    const baseDesk = row?.baseDesk ?? DEFAULT_PRICES[rate.provinceCode].desk;
    return {
      provinceCode: rate.provinceCode,
      baseHome,
      baseDesk,
      overrideHome: wilayaOverrideOf(baseHome, rate.homePrice, row?.overrideHome ?? null),
      overrideDesk: wilayaOverrideOf(baseDesk, rate.deskPrice, row?.overrideDesk ?? null),
      deliveryEnabled: rate.deliveryEnabled,
      deskEnabled: rate.deskEnabled,
    };
  });
}

/**
 * One commune merged with the merchant's edit (`setDeliveryFeeCommuneRates`, D3125): the overrides and switches are
 * the edit's, the base prices stay as stored (never written here). `null` when nothing is left, so the row goes.
 */
export function mergeCommuneRow(
  stored: CommuneRateRow | undefined,
  provinceCode: WilayaCode,
  edit: DeliveryFeeCommuneRateInput,
): CommuneRateRow | null {
  const baseHome = stored?.baseHome ?? null;
  const baseDesk = stored?.baseDesk ?? null;
  const merged: CommuneRateRow = {
    codeOns: edit.codeOns,
    provinceCode,
    baseHome,
    baseDesk,
    overrideHome: communeOverrideOf(baseHome, edit.homePrice, stored?.overrideHome ?? null),
    overrideDesk: communeOverrideOf(baseDesk, edit.deskPrice, stored?.overrideDesk ?? null),
    deliveryEnabled: edit.deliveryEnabled,
    deskEnabled: edit.deskEnabled,
  };
  return isEmptyCommuneRow(merged) ? null : merged;
}
