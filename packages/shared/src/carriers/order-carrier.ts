import type { TrackingStatus } from '../statuses/tracking-statuses';
import type { DispatchReason, ParcelState } from './dispatch';

/** The route that chooses one order's carrier; its body is `orderCarrierUpdateSchema`. */
export const ORDER_CARRIER_ROUTE = '/orders/:id/carrier';

/** The REST routes of a dispatch; `preflight`, `orders` and `agents` are declared before `batch` in the controller. */
export const DISPATCH_ROUTES = {
  /** POST `dispatchRequestSchema`, answers `dispatchPreflightResultSchema` and writes nothing. */
  preflight: '/orders/dispatch/preflight',
  /** POST `dispatchRequestSchema`, answers 202 and `dispatchStartResultSchema`. */
  dispatch: '/orders/dispatch',
  /** POST `dispatchOrdersRequestSchema`, answers {@link DispatchOrderView}s and writes nothing. */
  orders: '/orders/dispatch/orders',
  /** GET, answers {@link DispatchAgentView}s. */
  agents: '/orders/dispatch/agents',
  /** GET, answers `dispatchBatchResultSchema`. */
  batch: '/orders/dispatch/:batchId',
  /** GET, answers {@link OrderParcelView}. */
  parcel: '/orders/:id/parcel',
} as const;

/** The stable codes of the order carrier and dispatch routes, beside the account codes. */
export const ORDER_CARRIER_ERROR_CODES = {
  /** No order within the caller's reach has this id: another business's and unknown alike (404). */
  ORDER_NOT_FOUND: 'carriers.order-not-found',
  /** Only a Confirmed order can be given a carrier (409). */
  ORDER_NOT_CONFIRMED: 'carriers.order-not-confirmed',
  /** The order is at a carrier, or on its way there (409). */
  PARCEL_LIVE: 'carriers.order-has-parcel',
  /** The caller made no batch of this id: another member's, another business's and unknown alike (404). */
  BATCH_NOT_FOUND: 'carriers.batch-not-found',
  LOCATION_NOT_FOUND: 'carriers.location-not-found',
  LOCATION_UNAVAILABLE: 'carriers.location-unavailable',
  LOCATION_FORBIDDEN: 'carriers.location-forbidden',
} as const;
/** One of the {@link ORDER_CARRIER_ERROR_CODES}. */
export type OrderCarrierErrorCode = (typeof ORDER_CARRIER_ERROR_CODES)[keyof typeof ORDER_CARRIER_ERROR_CODES];

/** The code every order action answers (409) when another one held the order: nothing was written, so ask again (D5118). */
export const MOVE_CONFLICT_CODE = 'order-ops.move-conflict';

/** A carrier account as the dispatch dialog offers it: no setting and no credential. */
export interface DispatchAgentView {
  readonly id: string;
  readonly name: string;
  /** The catalogue key. */
  readonly system: string;
}

/** A stock location a parcel can leave from. */
export interface DispatchOriginView {
  readonly id: string;
  readonly name: string;
  readonly isDefault: boolean;
}

/**
 * One order as the dispatch dialog shows it, and no more: no phone and no address. An id the caller cannot reach, of
 * another business or unknown has no entry, all alike.
 */
export interface DispatchOrderView {
  readonly id: string;
  readonly orderNumber: string | null;
  readonly customerName: string;
  /** `label` is the variant's name today, or null once it is gone. */
  readonly items: readonly { readonly label: string | null; readonly quantity: number }[];
  /** The account chosen for the order; it may no longer exist. */
  readonly carrierAccountId: string | null;
  /** Where the store's parcels can leave from; empty for a member who may not see its stock locations. */
  readonly origins: readonly DispatchOriginView[];
}

/** The units of a parcel taken back while the location they had left from was closed. */
export interface ReroutedUnits {
  readonly closedLocation: string;
  readonly location: string;
}

/** Why a member must look at a dispatched parcel. */
export type ParcelCheck = 'amountUnsure' | 'orderNotShipped';

/** What `GET /orders/:id/parcel` answers: the order's newest parcel, or null before its first dispatch. */
export interface OrderParcelView {
  readonly parcel: {
    readonly id: string;
    readonly state: ParcelState;
    /** Why the dispatch failed. */
    readonly reason: DispatchReason | null;
    /** The account it went with, also once deleted. */
    readonly agent: DispatchAgentView;
    readonly trackingNumber: string | null;
    readonly trackingStatus: TrackingStatus | null;
    readonly openingAllowed: boolean;
    /** ISO 8601. */
    readonly createdAt: string;
    readonly dispatchedAt: string | null;
    /** The parcel ended (delivered or returned) but the order's own status says otherwise (P5.S2). */
    readonly orderDisagrees: boolean;
    /** What the member must check on a parcel taken over: what it collects, or an order that did not follow it. */
    readonly check: ParcelCheck | null;
    /** Null too for a member who may not see the store's stock locations. */
    readonly rerouted: ReroutedUnits | null;
  } | null;
}
