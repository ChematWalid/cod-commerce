/** The REST routes of carrier accounts; `catalogue` is declared before `account` in the controller. */
export const CARRIER_ROUTES = {
  catalogue: '/delivery/carriers/catalogue',
  accounts: '/delivery/carriers',
  account: '/delivery/carriers/:id',
  refundRates: '/delivery/carriers/:id/refund-rates',
  priceSync: '/delivery/carriers/:id/price-sync',
} as const;

/** The stable codes of the carrier accounts API; clients map them to translated messages. */
export const CARRIER_ACCOUNT_ERROR_CODES = {
  /** A body the shared schema refuses (422). */
  INVALID_INPUT: 'carriers.invalid-input',
  /** A connect form value is missing, unknown or malformed; the body's `fields` names each key (400). */
  FIELDS_INVALID: 'carriers.fields-invalid',
  /** The system is not in the catalogue, or is still "coming soon" (422). */
  SYSTEM_UNAVAILABLE: 'carriers.system-unavailable',
  /** The assignee is not an active member of the business (422). */
  ASSIGNEE_NOT_ELIGIBLE: 'carriers.assignee-not-eligible',
  /** The carrier refused the credentials; the code of `CarrierAuthError` (422). */
  AUTH_FAILED: 'carriers.auth-failed',
  /** No account of the business has this id: another business's and unknown alike (404). */
  NOT_FOUND: 'carriers.account-not-found',
  /** Parcels are being dispatched with the account, or a fee group names it (409). */
  BUSY: 'carriers.account-busy',
  /** Parcels it sent are still on the road; the body's `parcels` says how many (409). */
  HAS_PARCELS: 'carriers.account-has-parcels',
  /** Its carrier did not confirm parcels sent with it, and nobody answered for them; `parcels` says how many (409). */
  HAS_PARCELS_IN_DOUBT: 'carriers.account-has-parcels-in-doubt',
  /** Someone else saved the account while the carrier checked these credentials (409). */
  CHANGED: 'carriers.account-changed',
} as const;
/** One of the {@link CARRIER_ACCOUNT_ERROR_CODES}. */
export type CarrierAccountErrorCode = (typeof CARRIER_ACCOUNT_ERROR_CODES)[keyof typeof CARRIER_ACCOUNT_ERROR_CODES];
