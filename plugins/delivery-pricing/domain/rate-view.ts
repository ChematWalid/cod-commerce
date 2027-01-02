import type { DeliveryFeeCommuneRate, DeliveryFeeRate } from '@cod/shared';
import type { CommuneRateRow, WilayaRateRow } from './fee-group';
import { communePriceOf } from './method-price';

export const wilayaRateView = (row: WilayaRateRow): DeliveryFeeRate => ({
  provinceCode: row.provinceCode,
  homePrice: row.overrideHome ?? row.baseHome,
  deskPrice: row.overrideDesk ?? row.baseDesk,
  baseHomePrice: row.baseHome,
  baseDeskPrice: row.baseDesk,
  deliveryEnabled: row.deliveryEnabled,
  deskEnabled: row.deskEnabled,
  homeSet: row.overrideHome !== null,
  deskSet: row.overrideDesk !== null,
});

export const communeRateView = (row: CommuneRateRow, wilaya: WilayaRateRow | null): DeliveryFeeCommuneRate => ({
  codeOns: row.codeOns,
  provinceCode: row.provinceCode,
  homePrice: communePriceOf(row, wilaya, 'home'),
  deskPrice: communePriceOf(row, wilaya, 'desk'),
  baseHomePrice: row.baseHome,
  baseDeskPrice: row.baseDesk,
  deliveryEnabled: row.deliveryEnabled,
  deskEnabled: row.deskEnabled,
  homeSet: row.overrideHome !== null,
  deskSet: row.overrideDesk !== null,
});
