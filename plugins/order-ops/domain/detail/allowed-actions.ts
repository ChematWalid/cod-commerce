import {
  type CodOrderState,
  FINISHED_ORDER_STATES,
  isLegalTransition,
  ORDER_DETAIL_ACTIONS,
  type OrderDetailAction,
  type OrderEditReach,
  type PermissionKey,
} from '@cod/shared';

export interface ActionFlags {
  readonly hasDevice: boolean;
  readonly isSpam: boolean;
  readonly mergedAway: boolean;
  readonly isExchange: boolean;
  readonly isForFoundParcel: boolean;
  readonly editReach: OrderEditReach;
  readonly paymentEditable: boolean;
  readonly takesAcceptance: boolean;
  readonly hasAcceptance: boolean;
}

interface ActionRule {
  readonly permission: PermissionKey;
  readonly also?: readonly PermissionKey[];
  readonly when: (status: CodOrderState, flags: ActionFlags) => boolean;
}

const moves = (from: CodOrderState, to: CodOrderState): boolean => isLegalTransition(from, to);

const RULES: Readonly<Record<OrderDetailAction, ActionRule>> = {
  confirm: { permission: 'orders.confirm', when: (status) => moves(status, 'Confirmed') },
  cancel: { permission: 'orders.cancel', when: (status) => moves(status, 'Cancelled') },
  restore: {
    permission: 'orders.cancel',
    when: (status, { mergedAway, isExchange, isForFoundParcel }) =>
      status === 'Cancelled' && !mergedAway && !isExchange && !isForFoundParcel,
  },
  // A scheduled order may be given a new callback time, so it lists `schedule` too.
  schedule: { permission: 'orders.schedule', when: (status) => status === 'Pending' || status === 'Scheduled' },
  unschedule: { permission: 'orders.schedule', when: (status) => status === 'Scheduled' },
  set_custom_status: { permission: 'orders.edit', when: () => true },
  mark_spam: { permission: 'orders.edit', when: (status, { isSpam }) => status === 'Pending' && !isSpam },
  unmark_spam: { permission: 'orders.spam.unmark', when: (_status, { isSpam }) => isSpam },
  trust_device: { permission: 'orders.edit', when: (_status, { hasDevice }) => hasDevice },
  duplicate: { permission: 'orders.create', when: () => true },
  // The parcel and the carrier decide the rest when the form opens (D5308, D5309).
  exchange: { permission: 'orders.create', also: ['orders.returns.create'], when: (status) => status === 'Delivered' },
  edit: {
    permission: 'orders.edit',
    when: (_status, { editReach, paymentEditable }) => editReach !== 'note-only' && paymentEditable,
  },
  edit_items: {
    permission: 'orders.items.edit',
    when: (_status, { editReach, paymentEditable }) => editReach === 'all' && paymentEditable,
  },
  discount: {
    permission: 'orders.discount',
    when: (_status, { editReach, paymentEditable }) => editReach === 'all' && paymentEditable,
  },
  // A manager's action (D4401, R1): an assigned-only agent never hands work away; the picker lists the members.
  assign: {
    permission: 'orders.edit',
    also: ['orders.view-all', 'team.members.view'],
    when: (status) => !FINISHED_ORDER_STATES.includes(status),
  },
  dispatch: {
    permission: 'orders.dispatch',
    when: (status, { isForFoundParcel }) => status === 'Confirmed' && !isForFoundParcel,
  },
  record_acceptance: {
    permission: 'orders.acceptance.record',
    when: (_status, { takesAcceptance, hasAcceptance }) => takesAcceptance && !hasAcceptance,
  },
  correct_acceptance: {
    permission: 'orders.acceptance.correct',
    when: (_status, { takesAcceptance, hasAcceptance }) => takesAcceptance && hasAcceptance,
  },
};

export const DETAIL_ACTION_PERMISSIONS: readonly PermissionKey[] = [
  ...new Set(Object.values(RULES).flatMap(({ permission, also = [] }) => [permission, ...also])),
];

export function allowedActionsOf(
  status: CodOrderState,
  permissions: ReadonlySet<PermissionKey>,
  flags: ActionFlags,
): OrderDetailAction[] {
  return ORDER_DETAIL_ACTIONS.filter((action) => {
    const rule = RULES[action];
    const held = [rule.permission, ...(rule.also ?? [])].every((key) => permissions.has(key));
    return held && rule.when(status, flags);
  });
}
