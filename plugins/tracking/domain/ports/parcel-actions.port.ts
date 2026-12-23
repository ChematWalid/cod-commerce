import type { ParcelActionKind, ParcelActionStatus, ParcelStatusEvent, TenantScope } from '@cod/shared';
import type { TrackedParcel } from './apply-parcel-event.port';

/** A parcel as an action reads it. */
export interface ActionParcel extends TrackedParcel {
  readonly carrierAccountId: string;
}

/** What the parcel's carrier can be asked, and whether over the network. */
export interface ParcelCarrier {
  readonly usesNetwork: boolean;
  readonly undispatch: boolean;
  readonly validation: boolean;
  readonly polling: boolean;
}

/** The business's parcels; another business's are not found. */
export interface ActionParcels {
  find(scope: TenantScope, id: string): Promise<ActionParcel | null>;
  /** Locks the parcel's row; the order's row is locked first (`ORDER_LOCK_ORDER`). */
  lock(scope: TenantScope, id: string): Promise<ActionParcel | null>;
  byIds(scope: TenantScope, ids: readonly string[]): Promise<readonly ActionParcel[]>;
  ofOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly ActionParcel[]>;
  update(
    scope: TenantScope,
    id: string,
    patch: { state: 'undispatched'; stateAt: Date; undispatchedAt: Date },
  ): Promise<void>;
}

/** The carrier accounts of parcels, by id; a gone one is left out. */
export interface ParcelCarriers {
  of(scope: TenantScope, accountIds: readonly string[]): Promise<ReadonlyMap<string, ParcelCarrier>>;
}

/** The orders whose parcel the carrier gave up. */
export interface UndispatchedOrders {
  /** Takes the order's row lock. */
  lock(scope: TenantScope, parcel: TrackedParcel): Promise<void>;
  /** True for a Delivered or Returned order: nothing is left to take back, and no move leads out of it. */
  ended(scope: TenantScope, parcel: TrackedParcel): Promise<boolean>;
  /**
   * Gives a Shipped order back to Confirmed, holding its units again, and forgets the parcel on its read model. A
   * Cancelled order stays so, and its units, already in stock, are given back no second time.
   */
  undispatch(scope: TenantScope, parcel: TrackedParcel, requestedById: string | null): Promise<void>;
}

/** What the carrier answered for one parcel. */
export interface ActionOutcomes {
  readonly undispatch: boolean;
  readonly validate: boolean;
  readonly refresh: readonly ParcelStatusEvent[];
}

export interface ActionAnswer<Outcome> {
  readonly parcelId: string;
  readonly outcome: Outcome;
  /** The administrator who asked; null for a superadmin. */
  readonly requestedById: string | null;
  readonly createdAt: Date;
}

export interface ActionEnd {
  readonly status: Exclude<ParcelActionStatus, 'open'>;
  readonly code?: string;
}

/** What one kind of action means for the order. */
export interface ActionRule<Outcome> {
  /** Null while the parcel may be acted on, else how its action ends without a call. */
  check(scope: TenantScope, parcelId: string): Promise<ActionEnd | null>;
  /** Applies the carrier's answer inside `scope`'s transaction. */
  settle(scope: TenantScope, answer: ActionAnswer<Outcome>): Promise<ActionEnd>;
}
export type ActionRules = { readonly [Kind in ParcelActionKind]: ActionRule<ActionOutcomes[Kind]> };

/** The caller's transaction and which orders they may act on in it. */
export interface ReachedOrders {
  readonly scope: TenantScope;
  /** Those of `ids` within the order actions' reach (D4117, D5216). */
  of(ids: readonly string[]): Promise<ReadonlySet<string>>;
}

export interface ActionReach<Ctx> {
  /** Runs `work` in one tenant transaction; `need` names the permission: a kind of action's, `label`, `print` or `read`. */
  run<T>(
    ctx: Ctx,
    need: ParcelActionKind | 'label' | 'print' | 'read',
    work: (reached: ReachedOrders) => Promise<T>,
  ): Promise<T>;
  /** The caller's administrator, or null for a superadmin. */
  requesterOf(ctx: Ctx): Promise<string | null>;
}

/** The actions kept for the worker, which asks the carrier. */
export interface QueuedActions {
  /** The caller's transaction holds the locks of the orders, then of the parcels. */
  start(
    scope: TenantScope,
    request: { kind: ParcelActionKind; parcelIds: readonly string[]; requestedById: string | null },
  ): Promise<{ readonly batchId: string | null; readonly alreadyOpen: readonly string[] }>;
  /** Null for anyone but the requester. */
  batch(
    scope: TenantScope,
    batchId: string,
    requestedById: string | null,
  ): Promise<readonly { parcelId: string; status: ParcelActionStatus; code: string | null }[] | null>;
}

/** Where actions report; ids, codes and class names only, and no call may throw. */
export interface TrackingActionSignals {
  /** An action settled in the request, asking no carrier over the network. */
  settledInline(
    action: ActionEnd & { kind: ParcelActionKind | 'close-order'; codOrderId: string; error?: string },
  ): void;
  /** Events whose time cannot be read: left out, never dated "now". */
  eventsRejected(rejected: { parcelId: string; count: number }): void;
}
