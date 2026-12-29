import type { PermissionKey } from '@cod/shared';

/** The keys of the carriers routes. An account write needs its key on every live store (D5105). */
export const CARRIERS_PERMISSIONS = {
  view: 'delivery.carriers.view',
  connect: 'delivery.carriers.connect',
  edit: 'delivery.carriers.edit',
  delete: 'delivery.carriers.delete',
  dispatch: 'orders.dispatch',
  settleDoubt: 'orders.parcels.settle-doubt',
} as const satisfies Record<string, PermissionKey>;
