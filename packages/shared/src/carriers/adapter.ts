import type { DeliveryType } from '../storefront/checkout-constants';
import type { CarrierTrackingStatus } from '../statuses/tracking-statuses';
import type { WilayaCode } from '../wilayas/wilayas';
import type { CarrierRejection } from './dispatch';
import type { CarrierField } from './fields';
import type { GoodsToName } from './goods-text';
import type { CarrierCall } from './http';

/** One connected account as an adapter sees it for a call. `credentials` are revealed: never log or return them. */
export interface CarrierAccountView {
  readonly accountId: string;
  readonly system: string;
  /** The account's "validate on dispatch" switch, for carriers that hold a parcel until it is validated. */
  readonly autoValidate: boolean;
  readonly credentials: Readonly<Record<string, string>>;
  readonly config: Readonly<Record<string, string>>;
  /** Tells the saved login of this call from a later one; absent while a login is only being checked. */
  readonly loginStamp?: string;
}

/** One order as a carrier is asked to carry it; every buyer value comes from `cod_order` (issue 509). */
export interface ParcelInput {
  readonly reference: string;
  readonly orderNumber: string;
  readonly storeId: string;
  readonly recipient: {
    readonly name: string;
    readonly phoneE164: string;
    readonly wilayaCode: string;
    readonly communeOns: number;
    readonly address: string | null;
  };
  readonly deliveryType: DeliveryType;
  /** Cash to collect, whole DZD. */
  readonly collect: number;
  readonly note: string;
  readonly openingAllowed: boolean;
  /** `variantId` is ours, for a carrier that keeps its own product ids. */
  readonly items: readonly { readonly variantId: string; readonly label: string; readonly quantity: number }[];
  readonly weightGrams: number | null;
  /** The delivered parcel this one is exchanged for, or null; set only for an adapter with `supportsExchange`. */
  readonly exchangeOf: ParcelRef | null;
  /** The goods the courier takes back for `exchangeOf`, as `items` are labelled. */
  readonly exchangeGoods?: readonly GoodsToName[];
  /** What the goods are worth, whole DZD, when that is not `collect`: an exchange may collect nothing (D5307). */
  readonly goodsValue?: number;
}

/** A parcel the carrier already has. */
export interface ParcelRef {
  readonly reference: string;
  readonly trackingNumber: string;
  readonly carrierParcelId: string | null;
  /**
   * Whether the parcel was made with the account's present login. Without it, "no such parcel" proves nothing: the
   * number may belong to the account the merchant had before.
   */
  readonly isSameLogin?: boolean;
}

/** A parcel the carrier refused: it created nothing under this reference. */
export interface ParcelRejection {
  readonly reference: string;
  readonly reason: CarrierRejection;
  /** The carrier's own short explanation; never a credential or a request payload. */
  readonly detail: string | null;
}

/** What the carrier answered for one parcel. */
export type ParcelOutcome =
  | {
      readonly kind: 'accepted';
      readonly reference: string;
      readonly trackingNumber: string;
      readonly carrierParcelId: string | null;
      /** True when the carrier holds the parcel until it is validated. */
      readonly awaitingValidation: boolean;
      /**
       * True when `createParcels` did not make this parcel: the carrier already had it (looked up after a "duplicate
       * reference" answer, say), so it may be of an older version of the order. It is then accepted only if the order
       * is unchanged since before this create (issue 691). In doubt, set it; `findParcel` leaves it out.
       */
      readonly alreadyExisted?: boolean;
    }
  | ({ readonly kind: 'rejected' } & ParcelRejection);

/** One change of a parcel as a carrier reports it, by webhook or poll alike. */
export interface ParcelStatusEvent {
  readonly trackingNumber: string;
  /**
   * Null for a carrier status we do not map; `rawStatus` still says what it was. A carrier's own "cancelled" is null
   * too, never `returned`: no goods came back.
   */
  readonly status: CarrierTrackingStatus | null;
  /** Empty when the event tells no stage: a courier's remark in `note`, or a parcel the carrier does not know. */
  readonly rawStatus: string;
  /** ISO 8601 with offset. */
  readonly occurredAt: string;
  /** Stable per carrier event, so a replay or a second poll is applied once. */
  readonly eventKey: string;
  readonly note?: string;
  readonly driverPhone?: string;
  /**
   * The carrier only says where the parcel is now, not since when. `occurredAt` is then the moment before it was asked,
   * `eventKey` is not read, and the event counts only when it says something else than the last one.
   */
  readonly isCurrent?: true;
  /** The carrier cancelled the parcel: it is not asked for again. */
  readonly isGone?: true;
  /**
   * Asked for this parcel, the carrier said that it has none under this number. It counts only when it is said again and
   * again. Never for a parcel that is only missing from an answer, nor when `ParcelRef.isSameLogin` is not true.
   */
  readonly isUnknown?: true;
}

/** A webhook the gateway has already verified. */
export interface CarrierWebhookRequest {
  /** Lower-case header names. */
  readonly headers: Readonly<Record<string, string>>;
  readonly rawBody: Uint8Array;
  readonly contentType: string;
}

/** One price a carrier bills (D3107, D3125): a wilaya's (`codeOns` null) or one commune's. Whole DZD. */
export interface CarrierRate {
  readonly provinceCode: WilayaCode;
  readonly codeOns: number | null;
  readonly home: number;
  readonly desk: number;
}

/** What an adapter can do; screens and jobs read these, never the system name. */
export interface CarrierCapabilities {
  /** False for a carrier with no API (private courier): no rate limit, no breaker. */
  readonly usesNetwork: boolean;
  /**
   * A second create with the same reference returns the first parcel instead of making another, even while the first
   * create is still running: we ask again seconds after one that got no answer.
   */
  readonly idempotentReference: boolean;
  /** Parcels can wait to be validated (`validate`). */
  readonly validation: boolean;
  /** The carrier prints the label (`getLabels`); otherwise we render ours. */
  readonly ownLabel: boolean;
  /** Statuses are set by hand in the dashboard. */
  readonly manualStatus: boolean;
  /** A dispatched parcel can be taken back (`cancel`, or nothing to call without a network). */
  readonly undispatch: boolean;
  readonly webhook: boolean;
  readonly polling: boolean;
  readonly prices: boolean;
  readonly supportsExchange: boolean;
  /**
   * An account can be saved, but nothing can be sent with it yet: a dispatch is refused as `carrierNotReady`, no store may
   * default to it, and its sign-in is never said to be checked. Absent means parcels can be sent.
   */
  readonly connectOnly?: true;
  /** The carrier bills by volume, so the account's volumetric allowance applies; absent means it does not. */
  readonly volumetric?: boolean;
  /** Set with `volumetric`: how many cm³ the carrier bills as one kilogram. */
  readonly volumetricCm3PerKg?: number;
  /**
   * How long after a create began this carrier may still make the parcel, when that is longer than the platform's
   * `CARRIER_LIMITS.createGraceSeconds`; a shorter time changes nothing.
   */
  readonly lateCreateSeconds?: number;
  /** Which parcels a null of `findParcel` proves were never made; absent means none (D6139). */
  readonly notFoundIsProof?: 'every-parcel' | 'all-but-exchanges';
  /** The carrier is asked about a parcel by its own id, so a tracking number alone does not name one (D6140). */
  readonly needsCarrierParcelId?: true;
  /** The most parcels one `getStatuses` call of the poll names; absent means a hundred. */
  readonly pollBatchSize?: number;
  /** The most parcels one `validate` call names; absent means any number. */
  readonly validateBatchSize?: number;
}

/**
 * One carrier system (D5101). It reaches the carrier only through `call.http` and never opens a connection of its own
 * (D5122). Errors are the typed `Carrier*Error`s, and no error, detail or log may carry a credential or a request
 * payload.
 *
 * Several sessions build adapters at once, so extend this contract by optional methods and fields only.
 */
export interface CarrierAdapter {
  /** The catalogue key, unique across adapters. */
  readonly system: string;
  readonly capabilities: CarrierCapabilities;
  /** Built from unconfirmed sources: connecting it needs the `experimental-carriers.enabled` flag. */
  readonly experimental?: boolean;
  /** The connect form. */
  readonly form: readonly CarrierField[];

  /** Asks the carrier whether the credentials work; throws `CarrierAuthError` when they do not. */
  validateCredentials(account: CarrierAccountView, call: CarrierCall): Promise<void>;

  /**
   * Creates parcels and answers one outcome per parcel, matched by `reference`.
   *
   * A second real parcel costs the merchant money, so: answer `rejected`, or throw `CarrierAuthError` or
   * `CarrierRateLimitedError`, only when the carrier's answer proves nothing was created, or no create was sent
   * (`notSent`). Everything else (timeout, abort, server error, unreadable body) throws `CarrierUnavailableError` or
   * `CarrierNoAnswerError`, and the parcel counts as possibly created; so does a reference missing from the answer.
   * An outage of the reads before any create is a `CarrierUnavailableError` with `notSent`, and is tried again.
   * A parcel it only looked up is answered with `alreadyExisted`, and is never validated here: a validation at a
   * carrier is final, and the parcel may be of an old version (`awaitingValidation: true` where the carrier holds it).
   * Send `reference` to the carrier, never retry a create inside the adapter, and set `idempotentReference` only when
   * the carrier itself dedupes on it.
   */
  createParcels(
    account: CarrierAccountView,
    parcels: readonly ParcelInput[],
    call: CarrierCall,
  ): Promise<readonly ParcelOutcome[]>;

  /**
   * Looks a parcel up by the reference sent to `createParcels`, before any retry. Null means the carrier certainly
   * has none now: when it cannot tell, throw instead. A new create follows only once the earlier one can no longer
   * arrive (`lateCreateSeconds`).
   */
  findParcel?(account: CarrierAccountView, reference: string, call: CarrierCall): Promise<ParcelOutcome | null>;

  /** Cancels a parcel; false when the carrier refuses. Idempotent: a parcel already gone is a success. */
  cancel?(account: CarrierAccountView, parcel: ParcelRef, call: CarrierCall): Promise<boolean>;

  /**
   * Validates waiting parcels and answers the tracking numbers that are validated now, those that already were
   * included, so a retry never reads as a refusal.
   */
  validate?(account: CarrierAccountView, parcels: readonly ParcelRef[], call: CarrierCall): Promise<readonly string[]>;

  /** Polls the current events of these parcels. */
  getStatuses?(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]>;

  /** Whether this word of the carrier says that the buyer kept only part of the parcel; it only asks staff (D6617). */
  readsAsPartlyAccepted?(rawStatus: string): boolean;

  /** Reads the events of a verified webhook; the gateway handler checks the signature before calling this. */
  parseWebhook?(account: CarrierAccountView, request: CarrierWebhookRequest): readonly ParcelStatusEvent[];

  /** One PDF of the carrier's labels for these parcels, or null when it has none. */
  getLabels?(account: CarrierAccountView, parcels: readonly ParcelRef[], call: CarrierCall): Promise<Uint8Array | null>;

  /**
   * The prices the carrier bills, wilaya and commune rows kept apart; the adapter never merges or writes them (D5116).
   * Null: this carrier gives none. Empty: it answered and serves nowhere.
   */
  syncPrices?(account: CarrierAccountView, call: CarrierCall): Promise<readonly CarrierRate[] | null>;
}
