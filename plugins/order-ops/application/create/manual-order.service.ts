import { ACTIVITY_ACTIONS, type CreateOrderRequest, type OrderQuoteRequest, toSnowflake } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderPlacementRefusedError } from '../../domain/errors';
import type {
  MerchantOrder,
  OrderPlacerPort,
  OrderTotals,
  PlacedOrder,
} from '../../domain/ports/duplicate-order.port';
import type { OrderActivityPort } from '../../domain/ports/order-actions.port';
import type { ActionCaller } from '../action-caller';
import { type IdempotencyPorts, type NewOrder, placeOnce } from '../idempotent-placement';

/** What a manual create reads and writes through: the duplicate's placer, activity and idempotency claims. */
export interface ManualOrderPorts extends IdempotencyPorts {
  readonly placer: OrderPlacerPort;
  readonly activity: OrderActivityPort;
}

const merchantOrderOf = (request: OrderQuoteRequest): MerchantOrder => ({
  client: request.orderClient,
  lines: request.orderItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
});

/** Whether the placer would place these totals: every line available and the delivery priced. */
const orderable = (totals: OrderTotals): boolean => totals.unavailableVariantIds.length === 0 && totals.deliveryPriced;

/**
 * A merchant's order entered by hand (D4110, D4301): the duplicate's placement without a source order, in
 * `request.storeId`, which the caller has already authorized. The order is placed at the server's calculated total;
 * the total the agent saw must still be it. Dashboard orders skip the spam gate (the placer asks none). The new order
 * is unassigned (P4.S4 assigns the creator).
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
      target: `create:${request.storeId}`,
      body: request,
      place: () => this.place(caller, request),
    });
  }

  /** @throws {OrderPlacementRefusedError} `ORDER_CHANGED` when the orderable cart prices another total now. */
  private async place(caller: ActionCaller, request: CreateOrderRequest): Promise<PlacedOrder> {
    const order = merchantOrderOf(request);
    const totals = await this.ports.placer.quote(caller.scope, request.storeId, order);
    // An unorderable cart is left to the placer, which refuses it with the precise reason.
    if (orderable(totals) && totals.total !== request.expectedTotal) throw new OrderPlacementRefusedError(C.ORDER_CHANGED);
    const placed = await this.ports.placer.place(caller.scope, request.storeId, order);
    await this.ports.activity.recordOrder(caller.scope, {
      action: ACTIVITY_ACTIONS.ORDER_CREATED,
      summary: 'Order created from the dashboard',
      storeId: request.storeId,
      diff: { codOrderId: toSnowflake(placed.id), from: null, to: 'Pending', changedFields: [] },
    });
    return placed;
  }
}
