import type { BuiltOrder, OrderBuildRequest, OrderRecipient } from '../order-build';
import type { OperationContext } from './operation-context.port';

/**
 * The Vendure order steps of an intake (ADR 0004/0009, D3405), each on the intake transaction's context `ctx`, in this
 * order: guest customer → build (lines, custom fields, address, shipping, `ArrangingPayment`, total check) → COD
 * payment (stock allocation) → `Pending` → number.
 */
export interface OrderWriterPort {
  /** The business's guest customer for the recipient's phone (D3408); answers its id. */
  ensureGuest(ctx: OperationContext, businessId: string, recipient: OrderRecipient): Promise<string>;

  /**
   * Builds the order and moves it to `ArrangingPayment`.
   *
   * @throws OrderBuildRefusedError when Vendure refuses a step.
   * @throws OrderTotalMismatchError when the order total is not `request.total`.
   */
  buildOrder(ctx: OperationContext, request: OrderBuildRequest): Promise<BuiltOrder>;

  /**
   * Adds the COD payment, which allocates the stock and authorizes the order. `ctx` must be the transaction's own
   * context: it is marked as the intake's, the only one the COD method is eligible on (ADR 0009 §12).
   *
   * @throws OrderBuildRefusedError when the payment is refused.
   */
  addCodPayment(ctx: OperationContext, orderId: string): Promise<void>;

  /**
   * Moves the authorized order to `Pending`, which places it.
   *
   * @throws OrderBuildRefusedError when the transition is refused.
   */
  transitionPending(ctx: OperationContext, orderId: string): Promise<void>;

  /** Stores the order's display number (`#00000001`) on the Vendure order. */
  setOrderNumber(ctx: OperationContext, orderId: string, orderNumber: string): Promise<void>;
}
