import type { BlockCancelPolicy, CancelOrderRequest } from '@cod/shared';

/**
 * The cancel another plugin runs for a customer block (D4705): customers cancels the blocked buyer's unshipped orders
 * through it, within the caller's `orders.cancel` reach, under the same reason policy as a staff cancel (issue 619) and
 * noted "customer blocked".
 */
export interface OrderCanceller<Ctx> {
  /** The stores on which the caller may cancel every order (`orders.cancel` and `orders.view-all`); empty for none. */
  cancelStoresOf(ctx: Ctx): Promise<readonly string[]>;
  /** The business's live cancel reasons and whether one is required. */
  blockCancelPolicy(ctx: Ctx): Promise<BlockCancelPolicy>;
  /**
   * Checks the reason and note before anything is banned.
   * @throws the cancel policy's refusals: required, unknown or archived reason, missing note.
   */
  checkBlockCancel(ctx: Ctx, request: CancelOrderRequest): Promise<void>;
  /**
   * Cancels order `codOrderId` in its own transaction; an order already cancelled stays as it is.
   * @throws the order actions' refusals: not found outside the reach, an illegal move for a shipped order.
   */
  cancelForBlock(ctx: Ctx, codOrderId: string, request: CancelOrderRequest): Promise<void>;
}

/** Injection token of the {@link OrderCanceller} another plugin's module injects (P4.S7). */
export const ORDER_CANCELLER: unique symbol = Symbol('OrderCanceller');
