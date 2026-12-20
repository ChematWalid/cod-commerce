/**
 * The cancel another plugin runs for a customer block (D4705): customers cancels the blocked buyer's unshipped orders
 * through it, within the caller's `orders.cancel` reach, without the "require a cancel reason" policy (a bulk cancel
 * cannot ask a reason per order) and noted "customer blocked". The waiver is this method's, never a field of the REST
 * `CancelOrderRequest`.
 */
export interface OrderCanceller<Ctx> {
  /** The stores on which the caller may cancel every order (`orders.cancel` and `orders.view-all`); empty for none. */
  cancelStoresOf(ctx: Ctx): Promise<readonly string[]>;
  /**
   * Cancels order `codOrderId` in its own transaction; an order already cancelled stays as it is.
   * @throws the order actions' refusals: not found outside the reach, an illegal move for a shipped order.
   */
  cancelForBlock(ctx: Ctx, codOrderId: string): Promise<void>;
}

/** Injection token of the {@link OrderCanceller} another plugin's module injects (P4.S7). */
export const ORDER_CANCELLER: unique symbol = Symbol('OrderCanceller');
