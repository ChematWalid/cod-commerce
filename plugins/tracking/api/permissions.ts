import type { PermissionKey } from '@cod/shared';

/** The keys of the tracking routes. */
export const TRACKING_PERMISSIONS = {
  view: 'tracking.view',
  viewAll: 'tracking.view-all',
  update: 'tracking.update',
  deliver: 'orders.mark-delivered',
  markLost: 'orders.parcels.mark-lost',
  correctEnd: 'orders.parcels.correct-end',
  dispatch: 'orders.dispatch',
  orders: 'orders.view',
  print: 'orders.print-labels',
} as const satisfies Record<string, PermissionKey>;
