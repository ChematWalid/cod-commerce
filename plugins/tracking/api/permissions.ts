import type { PermissionKey } from '@cod/shared';

/** The keys of the tracking routes. */
export const TRACKING_PERMISSIONS = {
  view: 'tracking.view',
  update: 'tracking.update',
  deliver: 'orders.mark-delivered',
  dispatch: 'orders.dispatch',
  orders: 'orders.view',
} as const satisfies Record<string, PermissionKey>;
