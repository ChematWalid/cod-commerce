import type { BusinessWorld } from './world-types';

/** The ids of a business a call names. */
export interface OrderOpsTarget {
  readonly orderId: string;
  readonly reasonId: string;
  readonly statusId: string;
  readonly commentId: string;
  /** A manual discount on that order (D4303). */
  readonly discountId: string;
  /** The business's first store, which a create names in its body. */
  readonly storeId: string;
}

/*
 * The shape of the seeded order-ops rows, apart from the code that seeds them (order-ops-world.ts), so the runner and
 * the endpoint lists can name them without importing the seeder.
 */

/**
 * The order-ops rows (plugins/order-ops, P4.S1) of one business: a pending order its first store placed through the
 * storefront intake, a cancel reason, a custom status and a staff comment on that order, a custom order field (D4307) and its value on that order, and a manual discount on it (D4303).
 */
export interface OrderOpsWorld {
  readonly orderId: string;
  readonly reasonId: string;
  readonly reasonName: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly commentId: string;
  readonly commentBody: string;
  readonly fieldKey: string;
  readonly fieldLabel: string;
  readonly fieldValue: string;
  readonly discountId: string;
}

/** The order-ops rows of businesses A and B, filled by the controller with `seedOrderOps`. */
export const ORDER_OPS_WORLDS = new Map<'A' | 'B', OrderOpsWorld>();

/**
 * The order-ops rows of `business`.
 *
 * @throws Error when the controller has not run `seedOrderOps` (`order-ops-world.ts`) for it.
 */
export function orderOpsOf(business: BusinessWorld): OrderOpsWorld {
  const rows = ORDER_OPS_WORLDS.get(business.label);
  if (rows === undefined) throw new Error(`no order-ops rows for business ${business.label}: seedOrderOps must run`);
  return rows;
}

/** The ids and names of `rows`: none may show in another business's answer. */
export const orderOpsFingerprints = (rows: OrderOpsWorld): string[] => [
  rows.orderId,
  rows.reasonId,
  rows.reasonName,
  rows.statusId,
  rows.statusName,
  rows.commentId,
  rows.commentBody,
  rows.fieldKey,
  rows.fieldLabel,
  rows.fieldValue,
  rows.discountId,
];
