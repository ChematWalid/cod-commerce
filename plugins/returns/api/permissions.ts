import type { PermissionKey } from '@cod/shared';

/** The keys of the returns routes. */
export const RETURNS_PERMISSIONS = {
  create: 'orders.returns.create',
} as const satisfies Record<string, PermissionKey>;
