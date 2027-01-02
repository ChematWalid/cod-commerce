import { ACTIVITY_ENTITY_TYPES, type ActivityEntityType } from '@cod/shared';

const ENTITY_MESSAGE_IDS: Readonly<Record<ActivityEntityType, string>> = {
  [ACTIVITY_ENTITY_TYPES.ROLE]: 'rbac.target-role',
  [ACTIVITY_ENTITY_TYPES.MEMBER]: 'rbac.target-member',
  [ACTIVITY_ENTITY_TYPES.TEAM_MEMBER]: 'rbac.target-team-member',
  [ACTIVITY_ENTITY_TYPES.COMMISSION_CONFIG]: 'rbac.target-commission',
  [ACTIVITY_ENTITY_TYPES.PRODUCT]: 'rbac.target-product',
  [ACTIVITY_ENTITY_TYPES.CATALOG_JOB]: 'rbac.target-catalog-job',
  [ACTIVITY_ENTITY_TYPES.ORDER]: 'rbac.target-order',
  [ACTIVITY_ENTITY_TYPES.CANCEL_REASON]: 'rbac.target-cancel-reason',
  [ACTIVITY_ENTITY_TYPES.CUSTOM_STATUS]: 'rbac.target-custom-status',
  [ACTIVITY_ENTITY_TYPES.ORDER_SETTINGS]: 'rbac.target-order-settings',
  [ACTIVITY_ENTITY_TYPES.ASSIGNMENT_SETTINGS]: 'rbac.target-assignment-settings',
  [ACTIVITY_ENTITY_TYPES.ASSIGNMENT_RULE]: 'rbac.target-assignment-rule',
  [ACTIVITY_ENTITY_TYPES.CUSTOMER]: 'rbac.target-customer',
  [ACTIVITY_ENTITY_TYPES.CUSTOMER_EXPORT]: 'rbac.target-customer-export',
  [ACTIVITY_ENTITY_TYPES.CARRIER_ACCOUNT]: 'rbac.target-carrier-account',
  [ACTIVITY_ENTITY_TYPES.STOCK_ITEM]: 'rbac.target-stock-item',
  [ACTIVITY_ENTITY_TYPES.STOCK_LOCATION]: 'rbac.target-stock-location',
  [ACTIVITY_ENTITY_TYPES.PACKAGING]: 'rbac.target-packaging',
  [ACTIVITY_ENTITY_TYPES.STOCK_SHEET]: 'rbac.target-stock-sheet',
  [ACTIVITY_ENTITY_TYPES.PRODUCT_STUDY]: 'rbac.target-product-study',
  [ACTIVITY_ENTITY_TYPES.WALLET]: 'rbac.target-wallet',
  [ACTIVITY_ENTITY_TYPES.WALLET_ENTRY]: 'rbac.target-wallet-entry',
  [ACTIVITY_ENTITY_TYPES.WALLET_TRANSFER]: 'rbac.target-wallet-transfer',
  [ACTIVITY_ENTITY_TYPES.CARRIER_CHARGE]: 'rbac.target-carrier-charge',
  [ACTIVITY_ENTITY_TYPES.CARRIER_COLLECTION]: 'rbac.target-carrier-collection',
  [ACTIVITY_ENTITY_TYPES.REFUND_ENTRY]: 'rbac.target-refund-entry',
  [ACTIVITY_ENTITY_TYPES.COMPENSATION_ENTRY]: 'rbac.target-compensation-entry',
  [ACTIVITY_ENTITY_TYPES.FINANCE_SETTINGS]: 'rbac.target-finance-settings',
  [ACTIVITY_ENTITY_TYPES.EXPENSE]: 'rbac.target-expense',
  [ACTIVITY_ENTITY_TYPES.EXPENSE_ENTRY]: 'rbac.target-expense-entry',
  [ACTIVITY_ENTITY_TYPES.AD_SPEND]: 'rbac.target-ad-spend',
  [ACTIVITY_ENTITY_TYPES.EXCHANGE_RATE]: 'rbac.target-exchange-rate',
};

function isKnownEntityType(entityType: string): entityType is ActivityEntityType {
  return Object.hasOwn(ENTITY_MESSAGE_IDS, entityType);
}

/** The message naming a row's kind of target, or null for a type no feature writes yet. */
export function targetTypeMessageIdOf(entityType: string): string | null {
  return isKnownEntityType(entityType) ? ENTITY_MESSAGE_IDS[entityType] : null;
}

/** A text field of a diff, either plain (create, delete) or `{ before, after }` (update). */
function textFieldOf(diff: object, field: string): string | null {
  if (!(field in diff)) return null;
  const value: unknown = (diff as Record<string, unknown>)[field];
  if (typeof value === 'string') return value;
  if (typeof value !== 'object' || value === null || !('after' in value)) return null;
  return typeof value.after === 'string' ? value.after : null;
}

/**
 * The target's name a diff records: a role's or commission's `name`, or a Team member's `displayName` (D216). Null
 * when it records none, such as an invited member with no name yet.
 */
export function targetNameOf(diff: unknown): string | null {
  if (typeof diff !== 'object' || diff === null) return null;
  return textFieldOf(diff, 'name') ?? textFieldOf(diff, 'displayName');
}
