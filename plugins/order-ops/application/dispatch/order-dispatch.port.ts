import type { OrderActorKind, TenantScope } from '@cod/shared';

/** The order a dispatch acts on: its public id and its store. */
export interface DispatchOrder {
  readonly codOrderId: string;
  readonly storeId: string;
  /** Set once a carrier has the parcel: the goods have left, so a short hold refuses nothing. */
  readonly trackingNumber?: string | null;
  /** The stock location the parcel leaves from; the store's default when nobody named one. */
  readonly originId?: string | null;
  /** The fulfilment this dispatch opened in an earlier attempt: it keeps the units it took, wherever from. */
  readonly fulfilmentId?: string | null;
}

/** An order whose fulfilment is open. */
export interface OpenedOrder extends DispatchOrder {
  readonly fulfilmentId: string;
}

/** Who a parcel's move is recorded as: the carrier, the platform or a member. */
export interface ParcelActor {
  readonly actorKind: OrderActorKind;
  readonly actorId?: number | null;
}

/** An order a parcel carries, and who moves it. */
export type ParcelMove = OpenedOrder & { readonly actor: ParcelActor };

/** `left`: the order was not in a state the parcel can move (cancelled or moved by hand), so it was not touched. */
export type ParcelMoveResult = 'moved' | 'left';

/** What opening a fulfilment answers; a refusal wrote nothing. */
export type DispatchOpening =
  | { readonly kind: 'opened'; readonly fulfilmentId: string }
  | { readonly kind: 'refused'; readonly reason: 'notConfirmed' | 'stockShort' | 'locationShort' | 'partlyFulfilled' };

export type SentAgainOpening = DispatchOpening | { readonly kind: 'refused'; readonly reason: 'unitsChanged' };

/**
 * The only way to move an order through a fulfilment (D5111). Each call runs in the transaction `scope` carries, on the
 * order's store channel, whoever is signed in or nobody (a worker), and takes the order row lock first, so it never
 * interleaves with an edit or a cancel. Moves are recorded as the platform's: a dispatch is not a staff touch (D4413).
 * Any throw must roll the caller's transaction back.
 *
 * @throws {OrderNotFoundError} for an order that is not in that store of the scope's business, or a fulfilment that is
 * not the order's.
 */
export interface OrderDispatchPort {
  /** Takes the order row lock alone, for a caller that locks its own rows next (`ORDER_LOCK_ORDER`: the parcel). */
  lock(scope: TenantScope, order: DispatchOrder): Promise<void>;
  /**
   * Opens a fulfilment of every unit a Confirmed order holds: its stock is sold and the order stays Confirmed, but can
   * no longer be cancelled or have its items edited. An order with an open fulfilment of every unit answers that one.
   * One made by hand for some of them, or that an admin moved on (Vendure lets it go to Delivered and leaves the order
   * Confirmed), refuses `partlyFulfilled`: shipping would send half the order, or one the buyer has.
   */
  open(scope: TenantScope, order: DispatchOrder): Promise<DispatchOpening>;
  /** Like {@link open} for goods that may have left already: only while the order still holds exactly the units its `fulfilmentId` names, whatever the shelf holds. */
  openAsSent(scope: TenantScope, order: OpenedOrder): Promise<SentAgainOpening>;
  /** Whether {@link openAsSent} would open now; it locks nothing. */
  isAsSent(scope: TenantScope, order: OpenedOrder): Promise<boolean>;
  /** Whether a member moved the fulfilment by hand and the order has not come back or been cancelled since. */
  leftByHand(scope: TenantScope, order: OpenedOrder): Promise<boolean>;
  /**
   * Ships the open fulfilment under `trackingNumber`, which moves the order to Shipped; one an admin shipped, delivered
   * or cancelled by hand only gets the number.
   */
  ship(scope: TenantScope, order: OpenedOrder & { readonly trackingNumber: string }): Promise<void>;
  /** Cancels the open fulfilment, so the order holds its units again; one that is no longer open is left alone. */
  release(scope: TenantScope, order: OpenedOrder): Promise<void>;
  /** A Shipped order's parcel reached the buyer (P5.S2): the order is Delivered and its cash payment settled. */
  deliver(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult>;
  /**
   * A Confirmed order whose fulfilments were all marked delivered by hand, and whose parcel was delivered too: the order
   * goes through Shipped to Delivered and its cash payment is settled (#636). `left` when they do not hold every unit.
   */
  closeDelivered(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult>;
  /** The parcel of a Shipped order, or of a Confirmed one whose units all left, came back: Returned, its cash payment cancelled. */
  takeBack(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult>;
  /** Ships again an order whose parcel did not end as recorded; `left` when it has not ended or its fulfilments no longer hold every unit. */
  reopenEnded(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult>;
  /**
   * The carrier gave the parcel up: the fulfilment is cancelled, so the order holds its units again, and a Shipped
   * order is Confirmed again. A Cancelled order is left as it is: its units are already back in stock.
   */
  undispatch(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult>;
}

/** Injection token of the {@link OrderDispatchPort} another plugin's module injects (P5.S1). */
export const ORDER_DISPATCH: unique symbol = Symbol('OrderDispatchPort');
