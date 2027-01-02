/** Stable error codes of the roles and access API; clients map them to translated messages. */
export const RBAC_ERROR_CODES = {
  ROLE_NOT_FOUND: 'rbac.role-not-found',
  MEMBER_NOT_FOUND: 'rbac.member-not-found',
  BUILT_IN_IMMUTABLE: 'rbac.built-in-immutable',
  ROLE_IN_USE: 'rbac.role-in-use',
  NAME_TAKEN: 'rbac.name-taken',
  NAME_INVALID: 'rbac.name-invalid',
  DESCRIPTION_TOO_LONG: 'rbac.description-too-long',
  ROLE_LIMIT: 'rbac.role-limit',
  UNKNOWN_PERMISSION: 'rbac.unknown-permission',
  PRIVILEGE_EXCEEDED: 'rbac.privilege-exceeded',
  SELF_ASSIGNMENT: 'rbac.self-assignment',
  SELF_HELD_ROLE: 'rbac.self-held-role',
  OWNER_RESTRICTED: 'rbac.owner-restricted',
  LAST_OWNER: 'rbac.last-owner',
  STORE_NOT_ACCESSIBLE: 'rbac.store-not-accessible',
  STORE_ACCESS_INVALID: 'rbac.store-access-invalid',
  MEMBER_SUSPENDED: 'rbac.member-suspended',
} as const;

/** One of the {@link RBAC_ERROR_CODES} values. */
export type RbacErrorCode = (typeof RBAC_ERROR_CODES)[keyof typeof RBAC_ERROR_CODES];

/** Activity-log actions written by the roles, team and catalog features. */
export const ACTIVITY_ACTIONS = {
  ROLE_CREATED: 'rbac.role.created',
  ROLE_UPDATED: 'rbac.role.updated',
  ROLE_DELETED: 'rbac.role.deleted',
  ROLE_DUPLICATED: 'rbac.role.duplicated',
  MEMBER_ACCESS_CHANGED: 'rbac.member-access.changed',
  MEMBER_INVITED: 'team.member.invited',
  INVITATION_RESENT: 'team.invitation.resent',
  INVITATION_REVOKED: 'team.invitation.revoked',
  INVITATION_ACCEPTED: 'team.invitation.accepted',
  MEMBER_UPDATED: 'team.member.updated',
  MEMBER_DEACTIVATED: 'team.member.deactivated',
  MEMBER_REACTIVATED: 'team.member.reactivated',
  MEMBER_REMOVED: 'team.member.removed',
  SALARY_PAID: 'team.salary.paid',
  COMMISSION_CREATED: 'team.commission.created',
  COMMISSION_UPDATED: 'team.commission.updated',
  COMMISSION_DELETED: 'team.commission.deleted',
  CATALOG_PRODUCTS_BULK_EDITED: 'catalog.products.bulk-edit',
  CATALOG_PRODUCTS_IMPORTED: 'catalog.products.import',
  CATALOG_PRODUCT_LINK_IMPORTED: 'catalog.products.link-import',
  CATALOG_PRODUCTS_EXPORTED: 'catalog.products.export',
  CANCEL_REASON_CREATED: 'orders.cancel-reason.created',
  CANCEL_REASON_UPDATED: 'orders.cancel-reason.updated',
  CANCEL_REASON_ARCHIVED: 'orders.cancel-reason.archived',
  CUSTOM_STATUS_CREATED: 'orders.custom-status.created',
  CUSTOM_STATUS_UPDATED: 'orders.custom-status.updated',
  ORDER_SETTINGS_UPDATED: 'orders.settings.updated',
  /** A staff action moved an order between states (confirm, cancel, restore, schedule); the diff names the move. */
  ORDER_STATUS_CHANGED: 'orders.order.status-changed',
  /** A staff action changed an order without a move (custom status, spam flag, trusted device, a new callback time). */
  ORDER_UPDATED: 'orders.order.updated',
  /** Staff placed an order (a duplicate, D4110); the diff names the new order. */
  ORDER_CREATED: 'orders.order.created',
  /** Staff downloaded the customers CSV (D4708); the diff holds the row count only, never a buyer. */
  // Not `customers.export`: the dashboards share one message catalogue, where that id is the Export button.
  CUSTOMERS_EXPORTED: 'customers.list.exported',
  /** Staff changed a customer's internal note; the diff names the field, never the text. */
  CUSTOMER_NOTE_UPDATED: 'customers.customer.note-updated',
  /** Staff blocked a customer (D4705); the diff names the reason and the cancel counts, never the phone. */
  CUSTOMER_BLOCKED: 'customers.customer.blocked',
  /** Staff unblocked a customer. */
  CUSTOMER_UNBLOCKED: 'customers.customer.unblocked',
  /** Staff exported orders; the diff names the template and row count, never a buyer value. */
  ORDER_EXPORTED: 'orders.order.exported',
  /** Staff merged a duplicate into its oldest twin (D4806); the diff names the kept and the merged order. */
  ORDER_MERGED: 'orders.order.merged',
  /** The business changed how new orders are handed out (mode, reclaim time, hops, working hours; D4417). */
  ASSIGNMENT_SETTINGS_UPDATED: 'orders.assignment-settings.updated',
  ASSIGNMENT_RULE_CREATED: 'orders.assignment-rule.created',
  ASSIGNMENT_RULE_UPDATED: 'orders.assignment-rule.updated',
  ASSIGNMENT_RULE_DELETED: 'orders.assignment-rule.deleted',
  ASSIGNMENT_RULE_REORDERED: 'orders.assignment-rule.reordered',
  /** Carrier accounts (P5.S1); the diff names the system, the account and the changed fields, never a value. */
  CARRIER_ACCOUNT_CONNECTED: 'delivery.carrier-account.connected',
  CARRIER_ACCOUNT_UPDATED: 'delivery.carrier-account.updated',
  CARRIER_REFUND_RATES_UPDATED: 'delivery.carrier-account.refund-rates-updated',
  CARRIER_ACCOUNT_DELETED: 'delivery.carrier-account.deleted',
  STOCK_ADDED: 'inventory.stock.added',
  STOCK_ADJUSTED: 'inventory.stock.adjusted',
  STOCK_COUNTING_STOPPED: 'inventory.stock.counting-stopped',
  STOCK_TRANSFERRED: 'inventory.stock.transferred',
  STOCK_CONSOLIDATED: 'inventory.stock.consolidated',
  STOCK_EXPORTED: 'inventory.stock.exported',
  STOCK_IMPORTED: 'inventory.stock.imported',
  MISSING_UNITS_SETTLED: 'inventory.missing.settled',
  LOW_STOCK_CHANGED: 'inventory.low-stock.changed',
  BUY_PRICE_CHANGED: 'inventory.buy-price.changed',
  ORDER_COSTS_FILLED: 'inventory.order-costs.filled',
  LOCATION_CREATED: 'inventory.location.created',
  LOCATION_UPDATED: 'inventory.location.updated',
  LOCATION_DEFAULT_CHANGED: 'inventory.location.default-changed',
  LOCATION_CLOSED: 'inventory.location.closed',
  LOCATION_REOPENED: 'inventory.location.reopened',
  PACKAGING_CREATED: 'inventory.packaging.created',
  PACKAGING_UPDATED: 'inventory.packaging.updated',
  PACKAGING_ARCHIVED: 'inventory.packaging.archived',
  PACKAGING_RESTORED: 'inventory.packaging.restored',
  PACKAGING_ADJUSTED: 'inventory.packaging.adjusted',
  PRODUCT_STUDY_CREATED: 'finance.product-study.created',
  PRODUCT_STUDY_UPDATED: 'finance.product-study.updated',
  PRODUCT_STUDY_DUPLICATED: 'finance.product-study.duplicated',
  PRODUCT_STUDY_DELETED: 'finance.product-study.deleted',
  WALLET_CREATED: 'finance.wallet.created',
  WALLET_RENAMED: 'finance.wallet.renamed',
  WALLET_ARCHIVED: 'finance.wallet.archived',
  WALLET_RESTORED: 'finance.wallet.restored',
  WALLET_BALANCE_CORRECTED: 'finance.wallet.balance-corrected',
  CASH_ADDED: 'finance.cash.added',
  CASH_SPENT: 'finance.cash.spent',
  CASH_MOVED: 'finance.cash.moved',
  CAPITAL_ADDED: 'finance.capital.added',
  CAPITAL_REDUCED: 'finance.capital.reduced',
  CARRIER_CHARGE_PAID: 'finance.carrier-charge.paid',
  CARRIER_CHARGE_CORRECTED: 'finance.carrier-charge.corrected',
  CARRIER_PAYOUT_OWED_BACK_CORRECTED: 'finance.carrier-charge.owed-back-corrected',
  CARRIER_CHARGE_PAYMENT_UNDONE: 'finance.carrier-charge.payment-undone',
  CARRIER_COLLECTION_RECORDED: 'finance.carrier-collection.recorded',
  CARRIER_COLLECTION_UNDONE: 'finance.carrier-collection.undone',
  CARRIER_OPENING_BALANCE_RECORDED: 'finance.carrier-collection.opening-balance-recorded',
  REFUND_PAID: 'finance.refund.paid',
  REFUND_PAYMENT_CORRECTED: 'finance.refund.payment-corrected',
  REFUND_AMOUNT_CHANGED: 'finance.refund.amount-changed',
  COMPENSATION_AMOUNT_CHANGED: 'finance.compensation.amount-changed',
  COMPENSATION_RECEIVED: 'finance.compensation.received',
  COMPENSATION_GIVEN_BACK: 'finance.compensation.given-back',
  COMPENSATION_KEPT: 'finance.compensation.kept',
  COMPENSATION_CORRECTED: 'finance.compensation.corrected',
  RETURN_FEE_CHANGED: 'finance.return-fee.changed',
  FIXED_COSTS_TOLD: 'finance.fixed-costs.told',
  EXPENSE_ADDED: 'finance.expense.added',
  EXPENSE_CHANGED: 'finance.expense.changed',
  EXPENSE_STOPPED: 'finance.expense.stopped',
  EXPENSE_CORRECTED: 'finance.expense.corrected',
  SALARY_CORRECTED: 'finance.salary.corrected',
  AD_SPEND_RECORDED: 'finance.ad-spend.recorded',
  AD_SPEND_CORRECTED: 'finance.ad-spend.corrected',
  EXCHANGE_RATE_SET: 'finance.exchange-rate.set',
} as const;

/** One of the {@link ACTIVITY_ACTIONS} values. */
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[keyof typeof ACTIVITY_ACTIONS];

/**
 * The entity types activity rows are written with. Each names one kind of id, so filtering on a type and an id never
 * mixes an administrator (`member`) with a Team member (`team-member`).
 */
export const ACTIVITY_ENTITY_TYPES = {
  ROLE: 'role',
  MEMBER: 'member',
  TEAM_MEMBER: 'team-member',
  COMMISSION_CONFIG: 'commission-config',
  PRODUCT: 'product',
  CATALOG_JOB: 'catalog-job',
  ORDER: 'order',
  CANCEL_REASON: 'cancel-reason',
  CUSTOM_STATUS: 'custom-status',
  ORDER_SETTINGS: 'order-settings',
  ASSIGNMENT_SETTINGS: 'assignment-settings',
  ASSIGNMENT_RULE: 'assignment-rule',
  CUSTOMER: 'customer',
  /** A customers export; one business's exports share its id, as `order-settings` does. */
  CUSTOMER_EXPORT: 'customer-export',
  CARRIER_ACCOUNT: 'carrier-account',
  STOCK_ITEM: 'stock-item',
  STOCK_LOCATION: 'stock-location',
  PACKAGING: 'packaging',
  STOCK_SHEET: 'stock-sheet',
  PRODUCT_STUDY: 'product-study',
  WALLET: 'wallet',
  WALLET_ENTRY: 'wallet-entry',
  WALLET_TRANSFER: 'wallet-transfer',
  CARRIER_CHARGE: 'carrier-charge',
  CARRIER_COLLECTION: 'carrier-collection',
  REFUND_ENTRY: 'refund-entry',
  COMPENSATION_ENTRY: 'compensation-entry',
  FINANCE_SETTINGS: 'finance-settings',
  EXPENSE: 'expense',
  EXPENSE_ENTRY: 'expense-entry',
  AD_SPEND: 'ad-spend',
  EXCHANGE_RATE: 'exchange-rate',
} as const;

/** One of the {@link ACTIVITY_ENTITY_TYPES} values. */
export type ActivityEntityType = (typeof ACTIVITY_ENTITY_TYPES)[keyof typeof ACTIVITY_ENTITY_TYPES];

const ALL_STORES_ONLY_PREFIXES = [
  'team.',
  'finance.wallet.',
  'finance.cash.',
  'finance.capital.',
  'finance.carrier-charge.',
  'finance.carrier-collection.',
  'finance.return-fee.',
  'finance.fixed-costs.',
  'finance.expense.',
  'finance.salary.',
  'finance.ad-spend.',
  'finance.exchange-rate.',
] as const;

/**
 * Actions whose rows carry no store and describe a team member, its access or a commission (D217), or the money of
 * the whole business (D6326). rbac's activity query shows them only to viewers with all-store access, so a
 * store-limited viewer never learns of members outside its reach (D211). The member-access change counts too: every
 * Team action that touches access writes one next to its team row, and its diff names the member's roles and stores.
 */
export const ALL_STORES_ONLY_ACTIVITY_ACTIONS: readonly ActivityAction[] = Object.values(ACTIVITY_ACTIONS).filter(
  (action) =>
    ALL_STORES_ONLY_PREFIXES.some((prefix) => action.startsWith(prefix)) ||
    action === ACTIVITY_ACTIONS.MEMBER_ACCESS_CHANGED,
);

const ALL_STORES_ONLY_SET: ReadonlySet<string> = new Set(ALL_STORES_ONLY_ACTIVITY_ACTIONS);

/** Whether rows of `action` are shown only to viewers with all-store access (D217). */
export function isAllStoresOnlyActivityAction(action: string): boolean {
  return ALL_STORES_ONLY_SET.has(action);
}
