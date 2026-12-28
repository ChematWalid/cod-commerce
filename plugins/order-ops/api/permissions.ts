import type { PermissionKey } from '@cod/shared';

/**
 * The catalog keys order-ops' handlers require (D4102, D4113): no new key. The settings are read with `orders.view`,
 * since an agent who may only cancel still needs the reasons, and written with `store.settings.edit` held on every live
 * store of the business, since the settings are business-wide (D4120). Cancel and
 * restore share `orders.cancel`, schedule and unschedule `orders.schedule` (D4118); every order handler also needs
 * `orders.view` on the order's store (D4117); a custom status, the spam flag and a trusted device need `orders.edit`.
 */
export const ORDER_OPS_PERMISSIONS = {
  view: 'orders.view',
  settingsEdit: 'store.settings.edit',
  confirm: 'orders.confirm',
  cancel: 'orders.cancel',
  schedule: 'orders.schedule',
  edit: 'orders.edit',
  comment: 'orders.comment',
  commentsDelete: 'orders.comments.delete',
  /** A duplicate places a new order (D4102). */
  create: 'orders.create',
  /** A typed shipping price or a manual discount on an order (D4303), on top of `orders.edit`. */
  discount: 'orders.discount',
  /** An export holds every order of its store, so it needs every order of that store in reach (D4203). */
  viewAll: 'orders.view-all',
  /** The detail's assign picker lists the team (P4.S4, m12). */
  membersView: 'team.members.view',
  /** The detail lists Dispatch; the carriers endpoints check it (P5.S1). */
  dispatch: 'orders.dispatch',
  stockWarnings: 'orders.stock-warnings.view',
  stockView: 'inventory.stock.view',
  /** The detail lists Exchange; the returns endpoints check it (P5.S3, D5308). */
  returnsCreate: 'orders.returns.create',
} as const satisfies Record<string, PermissionKey>;
