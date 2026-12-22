import type { PermissionKey } from '@cod/shared';

/** The catalogue keys of the carrier account routes (D5105); a write needs its key on every live store. */
export const CARRIERS_PERMISSIONS = {
  view: 'delivery.carriers.view',
  connect: 'delivery.carriers.connect',
  edit: 'delivery.carriers.edit',
  delete: 'delivery.carriers.delete',
} as const satisfies Record<string, PermissionKey>;
