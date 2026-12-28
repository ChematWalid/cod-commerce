import type { PermissionKey } from '@cod/shared';

/** The catalog keys of the merchant order list (D3419): `view` opens it, `viewAll` widens it past assigned rows. */
export const COD_ORDER_PERMISSIONS = {
  view: 'orders.view',
  viewAll: 'orders.view-all',
} as const satisfies Record<string, PermissionKey>;

export const STOCK_WARNINGS_PERMISSION: PermissionKey = 'orders.stock-warnings.view';
