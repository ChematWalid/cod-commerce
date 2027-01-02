import type { DeliveryFeeCommuneRateInput, DeliveryFeeRateInput, WilayaCode } from '@cod/shared';
import { isEmptyCommuneRow } from './commune-rows';
import { DEFAULT_PRICES } from './default-prices';
import type { CommuneRateRow, WilayaRateRow } from './fee-group';

export function wilayaRowsOf(
  rates: readonly DeliveryFeeRateInput[],
  based: readonly Pick<WilayaRateRow, 'provinceCode' | 'baseHome' | 'baseDesk'>[],
): WilayaRateRow[] {
  const byCode = new Map(based.map((row) => [row.provinceCode, row]));
  return rates.map(({ provinceCode, homePrice, deskPrice, deliveryEnabled, deskEnabled }) => {
    const row = byCode.get(provinceCode);
    return {
      provinceCode,
      baseHome: row?.baseHome ?? DEFAULT_PRICES[provinceCode].home,
      baseDesk: row?.baseDesk ?? DEFAULT_PRICES[provinceCode].desk,
      overrideHome: homePrice,
      overrideDesk: deskPrice,
      deliveryEnabled,
      deskEnabled,
    };
  });
}

export function mergeCommuneRow(
  stored: CommuneRateRow | undefined,
  provinceCode: WilayaCode,
  edit: DeliveryFeeCommuneRateInput,
): CommuneRateRow | null {
  const merged: CommuneRateRow = {
    codeOns: edit.codeOns,
    provinceCode,
    baseHome: stored?.baseHome ?? null,
    baseDesk: stored?.baseDesk ?? null,
    overrideHome: edit.homePrice,
    overrideDesk: edit.deskPrice,
    deliveryEnabled: edit.deliveryEnabled,
    deskEnabled: edit.deskEnabled,
  };
  return isEmptyCommuneRow(merged) ? null : merged;
}
