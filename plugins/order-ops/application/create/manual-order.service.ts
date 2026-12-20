import { ACTIVITY_ACTIONS, type CreateOrderRequest, type OrderQuoteRequest, toSnowflake } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderPlacementRefusedError } from '../../domain/errors';
import type { CreatorAssignmentPort } from '../../domain/ports/creator-assignment.port';
import type { MerchantOrder, OrderPlacerPort, OrderTotals, PlacedOrder } from '../../domain/ports/duplicate-order.port';
import type { OrderActivityPort } from '../../domain/ports/order-actions.port';
import type { ActionCaller } from '../action-caller';
import { type IdempotencyPorts, type NewOrder, placeOnce } from '../idempotent-placement';

/** What a manual create reads and writes through: the duplicate's placer, activity, creator and idempotency claims. */
export interface ManualOrderPorts extends IdempotencyPorts {
  readonly placer: OrderPlacerPort;
  readonly activity: OrderActivityPort;
  readonly creator: CreatorAssignmentPort;
}

const merchantOrderOf = (request: OrderQuoteRequest): MerchantOrder => ({
  client: request.orderClient,
  lines: request.orderItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
});

/**
 * A merchant's order entered by hand (D4110, D4301): the duplicate's placement without a source order, in
 * `request.storeId`, which the caller has already authorized. The order is placed at the server's calculated total;
 * the total the agent saw must still be it, checked against the total placed, in the caller's transaction, so a refusal
 * rolls the placement back (row, stock, number, idempotency claim). Dashboard orders skip the spam gate (the placer
 * asks none). The new order is handed to its creator (D4412) inside the placement, so a replay writes nothing more.
 */
export class ManualOrderService {
  constructor(private readonly ports: ManualOrderPorts) {}

  /** The create form's live total: the order priced as {@link create} would place it; writes nothing. */
  quote(caller: ActionCaller, request: OrderQuoteRequest): Promise<OrderTotals> {
    return this.ports.placer.quote(caller.scope, request.storeId, merchantOrderOf(request));
  }

  /** Places the order once per idempotency `key` (D4300): a replay answers the order the key placed. */
  create(caller: ActionCaller, request: CreateOrderRequest, key: string): Promise<NewOrder> {
    return placeOnce(this.ports, caller, {
      key,
      source: 'create',
      target: `create:${request.storeId}`,
      body: request,
      place: () => this.place(caller, request),
    });
  }

  /**
   * @throws {OrderPlacementRefusedError} `ORDER_TOTAL_CHANGED` when the order was placed at another total than
   * `expectedTotal`: the caller's transaction must roll the placement back; the client re-calls `/orders/quote`.
   */
  private async place(caller: ActionCaller, request: CreateOrderRequest): Promise<PlacedOrder> {
    const placed = await this.ports.placer.place(caller.scope, request.storeId, merchantOrderOf(request));
    if (placed.total !== request.expectedTotal) throw new OrderPlacementRefusedError(C.ORDER_TOTAL_CHANGED);
    await this.ports.activity.recordOrder(caller.scope, {
      action: ACTIVITY_ACTIONS.ORDER_CREATED,
      summary: 'Order created from the dashboard',
      storeId: request.storeId,
      diff: { codOrderId: toSnowflake(placed.id), from: null, to: 'Pending', changedFields: [] },
    });
    await this.ports.creator.assignCreator(caller.scope, { codOrderId: placed.id, storeId: request.storeId });
    return placed;
  }
}
