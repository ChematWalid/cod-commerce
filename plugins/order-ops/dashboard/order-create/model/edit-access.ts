import type { OrderDetailDto } from '../../order-detail/dto';
import { isMasked } from '../../order-detail/model/buyer';
import { MANUAL_SHIPPING_ACTION } from '../constants';

const EDIT_ACTION = 'edit';
const EDIT_ITEMS_ACTION = 'edit_items';

const allows = (order: OrderDetailDto, action: string): boolean => order.allowedActions.includes(action);

export const mayEditDetailsOf = (order: OrderDetailDto): boolean => allows(order, EDIT_ACTION);

const FULL_REACH = 'all';
const CLOSED_REACH = 'note-only';
const BLOCKED_TITLE_ID = 'order-ops.form-edit-blocked-title';
const BLOCKED_BODY_IDS: Readonly<Record<string, string>> = {
  [CLOSED_REACH]: 'order-ops.form-edit-blocked-closed',
  contact: 'order-ops.form-edit-blocked-shipped',
};

export function blockedReasonOf(order: OrderDetailDto): { titleId: string; bodyId: string } | null {
  if (isMasked(order)) return { titleId: BLOCKED_TITLE_ID, bodyId: 'order-ops.form-edit-blocked-masked' };
  if (mayEditDetailsOf(order) || allows(order, EDIT_ITEMS_ACTION)) return null;
  if (order.editReach !== CLOSED_REACH && !order.paymentEditable) {
    return { titleId: BLOCKED_TITLE_ID, bodyId: 'order-ops.form-edit-blocked-payment' };
  }
  return {
    titleId: BLOCKED_TITLE_ID,
    bodyId: BLOCKED_BODY_IDS[order.editReach] ?? 'order-ops.form-edit-blocked-denied',
  };
}

export interface FormLocks {
  readonly contact: boolean;
  readonly destination: boolean;
  readonly lines: boolean;
}

export const formLocksOf = (order: OrderDetailDto): FormLocks => ({
  contact: !mayEditDetailsOf(order),
  destination: !mayEditDetailsOf(order) || order.editReach !== FULL_REACH,
  lines: !allows(order, EDIT_ITEMS_ACTION),
});

export const waitsForParcelAnswer = ({ awaitsParcelAnswer, editReach }: OrderDetailDto): boolean =>
  awaitsParcelAnswer && editReach !== FULL_REACH;

export function editNoticeIdOf(order: OrderDetailDto): string | null {
  if (waitsForParcelAnswer(order)) return 'order-ops.form-edit-parcel-in-doubt';
  if (order.editReach !== FULL_REACH) return 'order-ops.form-edit-reach-contact';
  const { contact, lines } = formLocksOf(order);
  if (contact) return 'order-ops.form-edit-items-only';
  return lines ? 'order-ops.form-edit-details-only' : null;
}

export const mayTypeShippingOf = (order: OrderDetailDto): boolean =>
  mayEditDetailsOf(order) && allows(order, MANUAL_SHIPPING_ACTION);
