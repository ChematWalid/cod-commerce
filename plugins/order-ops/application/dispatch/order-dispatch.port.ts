import type { TenantScope } from '@cod/shared';

/** The order a dispatch acts on: its public id and its store. */
export interface DispatchOrder {
  readonly codOrderId: string;
  readonly storeId: string;
}

/** An order whose fulfilment is open. */
export interface OpenedOrder extends DispatchOrder {
  readonly fulfilmentId: string;
}

/** What opening a fulfilment answers; a refusal wrote nothing. */
export type DispatchOpening =
  | { readonly kind: 'opened'; readonly fulfilmentId: string }
  | { readonly kind: 'refused'; readonly reason: 'notConfirmed' | 'stockShort' | 'partlyFulfilled' };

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
   * no longer be cancelled or have its items edited. An order with a live fulfilment of every unit answers that one;
   * one made by hand for some of them refuses `partlyFulfilled`, since shipping it would send half the order.
   */
  open(scope: TenantScope, order: DispatchOrder): Promise<DispatchOpening>;
  /** Ships the open fulfilment under `trackingNumber`, which moves the order to Shipped; one shipped by hand only gets the number. */
  ship(scope: TenantScope, order: OpenedOrder & { readonly trackingNumber: string }): Promise<void>;
  /**
   * Cancels a fulfilment not yet shipped, so the order holds its units again; one already cancelled is left alone.
   * @throws Error for a shipped fulfilment: its order has left Confirmed.
   */
  release(scope: TenantScope, order: OpenedOrder): Promise<void>;
}

/** Injection token of the {@link OrderDispatchPort} another plugin's module injects (P5.S1). */
export const ORDER_DISPATCH: unique symbol = Symbol('OrderDispatchPort');
