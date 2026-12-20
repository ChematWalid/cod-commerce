import type { PermissionKey } from '@cod/shared';

/**
 * The keys the customers handlers require or read (D4703, D4704): reading and changing customers, seeing full phones
 * and banning, the last two spam's own keys.
 */
export const CUSTOMERS_PERMISSIONS = {
  view: 'orders.customers.view',
  manage: 'orders.customers.manage',
  viewPhone: 'orders.spam.view-phone',
  spamManage: 'orders.spam.manage',
  spamView: 'orders.spam.view',
} as const satisfies Record<string, PermissionKey>;
