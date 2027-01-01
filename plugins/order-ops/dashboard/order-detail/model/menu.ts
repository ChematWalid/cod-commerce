import type { ReturnableOrderView } from '@cod/shared';
import { EXCHANGE_REASON_MESSAGE_IDS } from '../../model/return-messages';
import type { ExchangePrefillDto } from '../../order-create/dto';

/** One row of the More actions menu: the server's action name, its label, and whether it is a destructive one. */
export interface MenuItem {
  readonly action: string;
  readonly labelId: string;
  readonly destructive: boolean;
}

/**
 * Every action the menu can list, in display order. Confirm and Edit are buttons of the header, not menu rows. The
 * server decides which ones the caller may use: `allowedActions`, and `returnable` for "Goods are coming back".
 */
export const MENU_ITEMS: readonly MenuItem[] = [
  { action: 'schedule', labelId: 'order-ops.action-schedule', destructive: false },
  { action: 'unschedule', labelId: 'order-ops.action-unschedule', destructive: false },
  { action: 'set_custom_status', labelId: 'order-ops.action-set-status', destructive: false },
  { action: 'discount', labelId: 'order-ops.action-discount', destructive: false },
  { action: 'duplicate', labelId: 'order-ops.action-duplicate', destructive: false },
  { action: 'exchange', labelId: 'order-ops.action-exchange', destructive: false },
  { action: 'open_return', labelId: 'order-ops.action-open-return', destructive: false },
  { action: 'record_acceptance', labelId: 'order-ops.action-record-acceptance', destructive: false },
  { action: 'correct_acceptance', labelId: 'order-ops.action-correct-acceptance', destructive: false },
  { action: 'trust_device', labelId: 'order-ops.action-trust-device', destructive: false },
  { action: 'mark_spam', labelId: 'order-ops.action-mark-spam', destructive: true },
  { action: 'restore', labelId: 'order-ops.action-restore', destructive: false },
  { action: 'cancel', labelId: 'order-ops.action-cancel', destructive: true },
];

/** The menu rows for the actions the server allows, in display order; an unknown action name is not shown. */
export function menuItemsOf(allowedActions: readonly string[]): readonly MenuItem[] {
  const allowed = new Set(allowedActions);
  return MENU_ITEMS.filter((item) => allowed.has(item.action));
}

/** The menu row the server does not list by name: it offers it while `returnable` answers `ok`. */
export const OPEN_RETURN_ACTION = 'open_return';

/** What the menu lists and, for a row that cannot be used now, the sentence that says why. */
export interface OrderMenu {
  readonly actions: readonly string[];
  readonly blocked: Readonly<Record<string, string>>;
}

/** The menu from the server's three answers; an answer not there yet adds and blocks nothing. */
export function orderMenuOf(
  allowedActions: readonly string[],
  prefill: ExchangePrefillDto | undefined,
  returnable: ReturnableOrderView | undefined,
): OrderMenu {
  return {
    actions: returnable?.status === 'ok' ? [...allowedActions, OPEN_RETURN_ACTION] : allowedActions,
    blocked: prefill?.eligible === false ? { exchange: EXCHANGE_REASON_MESSAGE_IDS[prefill.reason] } : {},
  };
}

/** The dialogs the page opens; the other actions run at once. */
export type OrderDialog =
  'cancel' | 'schedule' | 'status' | 'discount' | 'contact' | 'spam' | 'trust' | 'goods-back' | 'acceptance';

/** Which dialog each menu action opens. */
export const DIALOG_OF_ACTION: Readonly<Record<string, OrderDialog>> = {
  cancel: 'cancel',
  schedule: 'schedule',
  set_custom_status: 'status',
  discount: 'discount',
  mark_spam: 'spam',
  trust_device: 'trust',
  [OPEN_RETURN_ACTION]: 'goods-back',
  record_acceptance: 'acceptance',
  correct_acceptance: 'acceptance',
};

/** The dialog an action opens, or undefined for an action that runs at once. */
export const dialogOfAction = (action: string): OrderDialog | undefined =>
  Object.hasOwn(DIALOG_OF_ACTION, action) ? DIALOG_OF_ACTION[action] : undefined;
