import type { OrderDetailDto } from '../../order-detail/dto';
import { isMasked } from '../../order-detail/model/buyer';
import { MANUAL_SHIPPING_ACTION } from '../constants';

const EDIT_ACTION = 'edit';
/** The server's reach word for an order whose items and delivery may still change. */
const FULL_REACH = 'all';
const BLOCKED_TITLE_ID = 'order-ops.form-edit-blocked-title';

/** Why an order cannot be edited, as the catalogue ids of a title and a sentence; null when it can. */
export function blockedReasonOf(order: OrderDetailDto): { titleId: string; bodyId: string } | null {
  if (isMasked(order)) return { titleId: BLOCKED_TITLE_ID, bodyId: 'order-ops.form-edit-blocked-masked' };
  if (order.allowedActions.includes(EDIT_ACTION)) return null;
  const closed = order.editReach === 'note-only';
  return {
    titleId: BLOCKED_TITLE_ID,
    bodyId: closed ? 'order-ops.form-edit-blocked-closed' : 'order-ops.form-edit-blocked-denied',
  };
}

/** What the form locks: items and delivery once the carrier holds the parcel (the server's `editReach`). */
export const itemsLockedOf = (order: OrderDetailDto): boolean => order.editReach !== FULL_REACH;

/** A typed delivery price is offered only when the server lists the caller's `discount` action. */
export const mayTypeShippingOf = (order: OrderDetailDto): boolean =>
  order.allowedActions.includes(MANUAL_SHIPPING_ACTION);
