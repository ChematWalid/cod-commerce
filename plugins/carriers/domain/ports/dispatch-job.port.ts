import type { CodOrderState, DispatchReason, TenantScope, TrackingStatus } from '@cod/shared';
import type { NewParcel, ParcelPatch, ParcelRecord } from '../parcel';

/** The business's parcels; another business's is not found. */
export interface ParcelStore {
  find(scope: TenantScope, id: string): Promise<ParcelRecord | null>;
  /** Like {@link find}, locked until the scope's transaction ends; the order's row is locked before it. */
  lock(scope: TenantScope, id: string): Promise<ParcelRecord | null>;
  update(scope: TenantScope, id: string, patch: ParcelPatch): Promise<void>;
  /** {@link update} in one statement, only while the job that took `lease` still holds the parcel; false when not. */
  updateHeld(scope: TenantScope, id: string, lease: Date, patch: ParcelPatch): Promise<boolean>;
  /**
   * Keeps what the carrier answered, whoever holds the parcel: the number is the only way back to a real parcel.
   * `duplicate`: another live parcel of the account has the number. `over`: the parcel no longer waits for one.
   */
  accept(scope: TenantScope, id: string, accepted: AcceptedParcel): Promise<'saved' | 'duplicate' | 'over'>;
}

/** What the carrier gave a parcel. */
export interface AcceptedParcel {
  readonly trackingNumber: string;
  readonly carrierParcelId: string | null;
  readonly trackingStatus: TrackingStatus;
  /** Of the order as the carrier has it. */
  readonly inputHash?: string;
}

/** The parcels of orders, for the dispatch request. */
export interface OrderParcels {
  /** Every parcel of the orders, newest first. */
  ofOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly ParcelRecord[]>;
  byIds(scope: TenantScope, ids: readonly string[]): Promise<readonly ParcelRecord[]>;
  /** Adds `dispatching` parcels, leaving out one whose order got a live parcel meanwhile (D5109). */
  insertAbsent(scope: TenantScope, parcels: readonly NewParcel[]): Promise<void>;
}

interface OrderRef {
  readonly codOrderId: string;
  readonly storeId: string;
}

/** An order's fulfilment, owned by order-ops (D5111); every call joins the scope's transaction. */
export interface OrderFulfilments {
  lock(scope: TenantScope, order: OrderRef): Promise<void>;
  open(
    scope: TenantScope,
    order: OrderRef & {
      readonly trackingNumber: string | null;
      readonly originId: string | null;
      readonly fulfilmentId: string | null;
    },
  ): Promise<
    | { readonly kind: 'opened'; readonly fulfilmentId: string }
    | { readonly kind: 'refused'; readonly reason: 'notConfirmed' | 'stockShort' | 'locationShort' | 'partlyFulfilled' }
  >;
  openAsSent(
    scope: TenantScope,
    order: OrderRef & { readonly fulfilmentId: string; readonly originId: string | null },
  ): Promise<{ readonly kind: 'opened'; readonly fulfilmentId: string } | { readonly kind: 'refused' }>;
  /** Ships the order; one moved by hand only gets the number. */
  ship(
    scope: TenantScope,
    order: OrderRef & { readonly fulfilmentId: string; readonly trackingNumber: string },
  ): Promise<void>;
  /** Gives the units back; does nothing for a fulfilment moved by hand or an order that has left Confirmed. */
  release(scope: TenantScope, order: OrderRef & { readonly fulfilmentId: string }): Promise<void>;
}

/** A parcel that went out. */
export interface DispatchedParcel extends OrderRef {
  readonly parcelId: string;
  readonly orderId: string;
  readonly carrierAccountId: string;
  readonly trackingNumber: string;
  readonly trackingStatus: TrackingStatus;
  readonly dispatchedAt: Date;
}

/** Whether the order left with its parcel. */
export interface ShippedOrder {
  /**
   * The state an admin's own move kept the order in, such as Cancelled, though the carrier has its parcel: no event says
   * it is coming, and someone must call the parcel back or put the order right. Null when it shipped.
   */
  readonly heldIn: CodOrderState | null;
}

/** Tells the rest of the platform, in the transaction that ships: the order's copies and `order.dispatched` (D5119). */
export interface DispatchAnnouncer {
  dispatched(scope: TenantScope, parcel: DispatchedParcel): Promise<ShippedOrder>;
}

/** The job of one parcel, as the queue carries it. */
export interface DispatchJob {
  readonly jobId: string;
  readonly parcelId: string;
  readonly businessId: string;
}

/** The dispatch queue. */
export interface DispatchQueuePort {
  /** One job per parcel, whose id is the parcel's: adding it twice runs it once. */
  add(scope: TenantScope, parcelId: string): Promise<void>;
  /** Hands the rest of `job`'s work to a new job that starts in `delayMs`; the caller then ends this one. */
  later(job: DispatchJob, delayMs: number): Promise<void>;
}

/** Which parcel a signal is about: ids only. */
export interface DispatchSignal {
  readonly parcelId: string;
  readonly businessId: string;
  readonly carrierAccountId: string;
  /** The catalogue key. */
  readonly system: string;
  /** When the dispatch was asked, for its whole duration. */
  readonly askedAt: Date;
}

/** Where a dispatch reports what it did, after it is committed; no call may throw or carry a buyer value. */
export interface DispatchSignals {
  /** A request refused an order before any parcel. */
  preflightRefused(refusal: { readonly businessId: string; readonly reason: DispatchReason }): void;
  /** A job took the parcel. */
  started(parcel: DispatchSignal): void;
  succeeded(parcel: DispatchSignal & ShippedOrder): void;
  /** `accountError`: the class of the error that kept its account, and so its `system`, from being read. */
  failed(parcel: DispatchSignal & { readonly reason: DispatchReason; readonly accountError?: string }): void;
  /** The attempt ended and another follows; `why` is a call failure's kind, or an error's class name. */
  putOff(parcel: DispatchSignal & { readonly why: string }): void;
  /** The carrier took a parcel whose row had ended or had its number already, so nobody may be following it. */
  answerUnsaved(parcel: Omit<DispatchSignal, 'system' | 'askedAt'> & { readonly reference: string }): void;
  /** The parcels are saved but their jobs are not queued: the reconciler queues them. */
  notQueued(lost: { readonly businessId: string; readonly count: number; readonly error: string }): void;
  /** A parcel that keeps failing could not be ended either; it is tried again with the next job. */
  giveUpFailed(parcel: { readonly businessId: string; readonly parcelId: string; readonly error: string }): void;
  /** Runs one request's batch in its span. */
  batch<T>(work: () => Promise<T>): Promise<T>;
  /** Runs one attempt of a parcel's job in its span. */
  parcel<T>(work: () => Promise<T>): Promise<T>;
}
