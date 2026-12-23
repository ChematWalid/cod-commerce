import type { PermissionKey } from '@cod/shared';

/** The keys of the returns routes. */
export const RETURNS_PERMISSIONS = {
  view: 'orders.returns.view',
  create: 'orders.returns.create',
  process: 'orders.returns.process',
} as const satisfies Record<string, PermissionKey>;
