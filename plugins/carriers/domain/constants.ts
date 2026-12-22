import type { ParcelState } from '@cod/shared';

/** Whether an account's credentials work; a refused sign-in sets `auth_failed` until they are saved again (D5112). */
export const CARRIER_ACCOUNT_STATUSES = ['active', 'auth_failed'] as const;
/** One of the {@link CARRIER_ACCOUNT_STATUSES}. */
export type CarrierAccountStatus = (typeof CARRIER_ACCOUNT_STATUSES)[number];

/** The states of a parcel that is, or may soon be, at the carrier: an order has one such parcel at most (D5109). */
export const LIVE_PARCEL_STATES = ['dispatching', 'dispatched'] as const satisfies readonly ParcelState[];
