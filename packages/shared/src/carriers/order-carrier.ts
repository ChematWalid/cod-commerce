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
  /** GET, answers {@link ParcelDoubtView}s to who may settle them. */
  doubts: '/orders/:id/parcel-doubts',
  /** POST `settleDoubtRequestSchema`, answers {@link SettledDoubtView}. */
  settleDoubt: '/orders/:id/parcel-doubts/settle',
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
  /** The order has no such parcel (404). */
  PARCEL_NOT_FOUND: 'carriers.parcel-not-found',
  /** The parcel is not in doubt; the body's `answer` says how it was settled (409). */
  PARCEL_ANSWERED: 'carriers.parcel-answered',
  /** The carrier was found to have the parcel, so it was sent (409). */
  PARCEL_FOUND: 'carriers.parcel-found',
  /** No lookup found the parcel, so its number must be given (422). */
  TRACKING_NUMBER_REQUIRED: 'carriers.tracking-number-required',
  /** The carrier is asked about a parcel by its own id, which must be given too (422). */
  CARRIER_PARCEL_ID_REQUIRED: 'carriers.carrier-parcel-id-required',
  /** Another live parcel of the account has the number (409). */
  TRACKING_NUMBER_TAKEN: 'carriers.tracking-number-taken',
  /** The order changed since the parcel was sent, so it cannot follow it (409). */
  ORDER_CANNOT_FOLLOW: 'carriers.order-cannot-follow',
  /** An order can follow the parcel, or one may once another parcel of it has left, so it is not dealt with by hand (409). */
  PARCEL_NOT_BY_HAND: 'carriers.parcel-not-by-hand',
  /** The answers about the last counts don't fit the counts there are; the body's `countedSince` lists them (409). */
  PARCEL_COUNTED_SINCE: 'carriers.parcel-counted-since',
} as const;
/** One of the {@link ORDER_CARRIER_ERROR_CODES}. */
export type OrderCarrierErrorCode = (typeof ORDER_CARRIER_ERROR_CODES)[keyof typeof ORDER_CARRIER_ERROR_CODES];

/** The code every order action answers (409) when another one held the order: nothing was written, so ask again (D5118). */
export const MOVE_CONFLICT_CODE = 'order-ops.move-conflict';
/** The code a cancel answers (409) while nobody has said whether the order's parcel was sent (D6143). */
export const PARCEL_IN_DOUBT_CODE = 'order-ops.parcel-in-doubt';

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

/** What a member may say of a parcel its carrier never confirmed (D6140). */
export const DOUBT_ANSWERS = ['neverSent', 'carrierHasIt', 'handledByHand'] as const;
export type DoubtAnswer = (typeof DOUBT_ANSWERS)[number];

/** A product of a parcel that was counted after its units were left out of the stock; `countedAt` names the count. */
export interface CountedSinceView {
  readonly variantId: string;
  readonly name: string;
  /** ISO 8601. */
  readonly countedAt: string;
}

/** A product of a parcel whose goods came back, and whether its last count had them already. */
export interface ProductBack {
  readonly name: string;
  readonly wasBack: boolean;
}

/** What putting a parcel's goods back on the shelf did, or the counts that must be answered for first. */
export type UnitsBackOutcome =
  | { readonly kind: 'settled'; readonly products: readonly ProductBack[] }
  | { readonly kind: 'countedSince'; readonly products: readonly CountedSinceView[] };

/** A parcel the carrier never confirmed: nobody knows whether it has it, or it was found and the order does not follow it. */
export interface ParcelDoubtView {
  readonly parcelId: string;
  readonly state: 'inDoubt' | 'notAdopted';
  readonly agent: DispatchAgentView;
  /** ISO 8601. */
  readonly sentAt: string;
  readonly foundNumber: string | null;
  /** When someone or the carrier said it was never sent, ISO 8601. */
  readonly neverSentAt: string | null;
  readonly isCarrierStillAsked: boolean;
  /** The answers that can be given now; saying one needs `orders.parcels.settle-doubt`. */
  readonly answers: readonly DoubtAnswer[];
  /** The order that follows the parcel once `carrierHasIt` is said; null while none can. */
  readonly leadsTo: 'thisOrder' | 'ownOrder' | null;
  readonly blockedBy: 'productDeleted' | 'siblingLeaving' | null;
  /** What must come with `carrierHasIt`. */
  readonly needsTrackingNumber: boolean;
  readonly needsCarrierParcelId: boolean;
  /** What must be answered with `handledByHand` when the goods came back. */
  readonly countedSince: readonly CountedSinceView[];
}

/** `shipped`: the order follows its parcel. `ownOrder`: one made for it does. `ownOrderFailed`: making it failed and is tried again. `recorded`: only shown. `handledByHand`: no order follows it, for good. */
export interface SettledDoubtView {
  readonly outcome: 'neverSent' | 'shipped' | 'ownOrder' | 'ownOrderFailed' | 'recorded' | 'handledByHand';
  readonly ownOrder: { readonly id: string; readonly orderNumber: string } | null;
  /** The products the shelf did not have enough of when the order shipped, by name. */
  readonly shortItems: readonly string[];
}

/** What `GET /orders/:id/parcel` answers: the order's newest parcel, or null before its first dispatch. */
export interface OrderParcelView {
  readonly doubts: readonly ParcelDoubtView[];
  readonly parcel: {
    readonly id: string;
    readonly state: ParcelState;
    /** Why the dispatch failed. */
    readonly reason: DispatchReason | null;
    /** The carrier turned out to have it, and another order was made for it. */
    readonly hasOwnOrder: boolean;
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
