import type { PermissionKey } from '@cod/shared';

/** The keys the spam handlers require (D4510): reading held orders and lists, acting on them, seeing full phones. */
export const SPAM_PERMISSIONS = {
  view: 'orders.spam.view',
  manage: 'orders.spam.manage',
  viewPhone: 'orders.spam.view-phone',
} as const satisfies Record<string, PermissionKey>;
