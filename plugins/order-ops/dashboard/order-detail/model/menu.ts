/** One row of the More actions menu: the server's action name, its label, and whether it is a destructive one. */
export interface MenuItem {
  readonly action: string;
  readonly labelId: string;
  readonly destructive: boolean;
}

/**
 * Every action the menu can list, in display order. Confirm and Edit are buttons of the header, not menu rows. The
 * server decides which ones the caller may use (`allowedActions`); exchange has no row until it exists (P5.S3).
 */
export const MENU_ITEMS: readonly MenuItem[] = [
  { action: 'schedule', labelId: 'order-ops.action-schedule', destructive: false },
  { action: 'unschedule', labelId: 'order-ops.action-unschedule', destructive: false },
  { action: 'set_custom_status', labelId: 'order-ops.action-set-status', destructive: false },
  { action: 'discount', labelId: 'order-ops.action-discount', destructive: false },
  { action: 'duplicate', labelId: 'order-ops.action-duplicate', destructive: false },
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

/** The dialogs the page opens; the other actions run at once. */
export type OrderDialog = 'cancel' | 'schedule' | 'status' | 'discount' | 'contact' | 'spam' | 'trust';

/** Which dialog each menu action opens. */
export const DIALOG_OF_ACTION: Readonly<Record<string, OrderDialog>> = {
  cancel: 'cancel',
  schedule: 'schedule',
  set_custom_status: 'status',
  discount: 'discount',
  mark_spam: 'spam',
  trust_device: 'trust',
};

/** The dialog an action opens, or undefined for an action that runs at once. */
export const dialogOfAction = (action: string): OrderDialog | undefined =>
  Object.hasOwn(DIALOG_OF_ACTION, action) ? DIALOG_OF_ACTION[action] : undefined;
