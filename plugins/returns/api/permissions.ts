import type { PermissionKey } from '@cod/shared';

/** The keys of the returns routes. */
export const RETURNS_PERMISSIONS = {
  view: 'orders.returns.view',
  create: 'orders.returns.create',
  process: 'orders.returns.process',
  recordAcceptance: 'orders.acceptance.record',
  correctAcceptance: 'orders.acceptance.correct',
  /** An exchange places an order too (D5308). */
  createOrder: 'orders.create',
} as const satisfies Record<string, PermissionKey>;
