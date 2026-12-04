import type { PermissionKey } from '@cod/shared';

/**
 * The catalog keys order-ops' handlers require (D4102, D4113): no new key. The settings are read with `orders.view`,
 * since an agent who may only cancel still needs the reasons, and written with `store.settings.edit`.
 */
export const ORDER_OPS_PERMISSIONS = {
  view: 'orders.view',
  settingsEdit: 'store.settings.edit',
} as const satisfies Record<string, PermissionKey>;
