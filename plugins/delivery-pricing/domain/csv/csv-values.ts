import type { DeliveryFeeCsvValues } from '@cod/shared';
import type { CommuneRateRow, WilayaRateRow } from '../fee-group';
import { communePriceOf } from '../method-price';

/** A wilaya row's effective prices (override ?? base) and switches, as a CSV row and its diff show them. */
export const wilayaValuesOf = (row: WilayaRateRow): DeliveryFeeCsvValues => ({
  homePrice: row.overrideHome ?? row.baseHome,
  deskPrice: row.overrideDesk ?? row.baseDesk,
  deliveryEnabled: row.deliveryEnabled,
  deskEnabled: row.deskEnabled,
});

/** A commune row's own prices and switches beside its `wilaya` row; `null` inherits the wilaya's (D3125). */
export const communeValuesOf = (row: CommuneRateRow, wilaya: WilayaRateRow | null): DeliveryFeeCsvValues => ({
  homePrice: communePriceOf(row, wilaya, 'home'),
  deskPrice: communePriceOf(row, wilaya, 'desk'),
  deliveryEnabled: row.deliveryEnabled,
  deskEnabled: row.deskEnabled,
});
