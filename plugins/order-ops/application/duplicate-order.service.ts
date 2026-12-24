import { ACTIVITY_ACTIONS, type DashboardOrderClient, type DuplicateOrderRequest, toSnowflake } from '@cod/shared';
import { type DuplicateItem, duplicateCartOf } from '../domain/duplicate';
import { OrderNotFoundError } from '../domain/errors';
import type { CreatorAssignmentPort } from '../domain/ports/creator-assignment.port';
import type { DashboardOrderRequestStore } from '../domain/ports/dashboard-order-request.port';
import type {
  MerchantOrder,
  OrderCopy,
  OrderCopyPort,
  OrderPlacerPort,
  OrderTotals,
  PlacedOrder,
} from '../domain/ports/duplicate-order.port';
import type { ActionOrder, ActionOrderReader, OrderActivityPort } from '../domain/ports/order-actions.port';
import type { OrderFlowSignals } from '../domain/ports/order-signals.port';
import { type ActionCaller, callerOrderOf } from './action-caller';
import { type NewOrder, placeOnce } from './idempotent-placement';

/** What the duplicate reads and writes through. */
export interface DuplicateOrderPorts {
  readonly orders: ActionOrderReader;
  readonly copies: OrderCopyPort;
  readonly placer: OrderPlacerPort;
  readonly activity: OrderActivityPort;
  readonly requests: DashboardOrderRequestStore;
  readonly signals: OrderFlowSignals;
  readonly creator: CreatorAssignmentPort;
}

/**
 * The duplicate form's starting point: the order's buyer and cart, its carrier account as stored (it may have been
 * deleted since, which carriers reads as none, M14), the total it was placed at and the total the same cart costs today.
 */
export interface DuplicatePrefill {
  readonly client: DashboardOrderClient;
  readonly items: readonly DuplicateItem[];
  readonly deliveryAgentId: string | null;
  readonly original: { readonly total: number };
  readonly calculated: OrderTotals;
  readonly copiedFrom: string | null;
}

/** What makes a duplicate an exchange (P5.S3, B1). Both steps run once, by the call that claims the idempotency key. */
export interface ExchangePlacement {
  /** The idempotency key. */
  readonly key: string;
  /** Runs before anything is placed: locks and checks the original, and answers the account the parcel must go with. */
  readonly beforePlace: () => Promise<{ readonly carrierAccountId: string }>;
  /** Runs once the order is placed, in the same transaction: a throw leaves nothing placed. */
  readonly afterPlace: (placed: PlacedOrder) => Promise<void>;
}

/** The new order a duplicate placed. */
export type DuplicatedOrder = NewOrder;

const merchantOrderOf = ({ orderClient, orderItems }: DuplicateOrderRequest): MerchantOrder => ({
  client: orderClient,
  lines: orderItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
});

/**
 * Duplicates an order (D4110): the prefill re-prices the order's cart at today's prices; the duplicate places the
 * buyer and lines the merchant sends as a new pending order at the server's calculated total, never at a sent price.
 * Both read the source order within the caller's reach (another's is not found) and run in the caller's transaction,
 * with one activity row for the new order; the new order is handed to its creator (D4412).
 */
export class DuplicateOrderService {
  constructor(private readonly ports: DuplicateOrderPorts) {}

  async prefill(caller: ActionCaller, id: string): Promise<DuplicatePrefill> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const copy = await this.copyOf(caller, order);
    const items = duplicateCartOf(copy.lines);
    const calculated = await this.ports.placer.quote(caller.scope, order.storeId, {
      client: copy.client,
      lines: items,
    });
    return {
      client: copy.client,
      items,
      deliveryAgentId: order.carrierAccountId,
      original: { total: copy.total },
      calculated,
      copiedFrom: copy.orderNumber,
    };
  }

  /** What the buyer and lines of `request` cost today in the store of order `id`; writes nothing. */
  async quote(caller: ActionCaller, id: string, request: DuplicateOrderRequest): Promise<OrderTotals> {
    const { storeId } = await callerOrderOf(this.ports.orders, caller, id);
    return this.ports.placer.quote(caller.scope, storeId, merchantOrderOf(request));
  }

  /**
   * Places the copy in the source order's store, once per idempotency `key` (D4300): a replay answers the order the
   * key placed and writes nothing. The copy takes the source's carrier, or the store's default when it has none; the
   * request names none, since nothing here can check that an account is the business's.
   */
  duplicate(caller: ActionCaller, id: string, request: DuplicateOrderRequest, key: string): Promise<DuplicatedOrder> {
    return this.placeCopy(caller, id, request, { key });
  }

  /**
   * {@link duplicate}, for an order that gives goods of the source back (P5.S3): `exchange`'s steps run around the
   * placement, and the copy takes the account they answer. The key stands for the whole `request`, whatever it adds.
   */
  exchange(
    caller: ActionCaller,
    id: string,
    request: DuplicateOrderRequest,
    exchange: ExchangePlacement,
  ): Promise<DuplicatedOrder> {
    return this.placeCopy(caller, id, request, { key: exchange.key, exchange });
  }

  private async placeCopy(
    caller: ActionCaller,
    id: string,
    request: DuplicateOrderRequest,
    { key, exchange }: { readonly key: string; readonly exchange?: ExchangePlacement },
  ): Promise<DuplicatedOrder> {
    const source = await callerOrderOf(this.ports.orders, caller, id);
    const kind = exchange === undefined ? 'duplicate' : 'exchange';
    return placeOnce(this.ports, caller, {
      key,
      source: kind,
      target: `${kind}:${source.id}`,
      body: request,
      place: () => this.place(caller, source, request, exchange),
    });
  }

  private async place(
    caller: ActionCaller,
    source: ActionOrder,
    request: DuplicateOrderRequest,
    exchange?: ExchangePlacement,
  ): Promise<PlacedOrder> {
    const { carrierAccountId } = exchange === undefined ? source : await exchange.beforePlace();
    const placed = await this.ports.placer.place(caller.scope, source.storeId, {
      ...merchantOrderOf(request),
      ...(carrierAccountId === null ? {} : { carrierAccountId }),
    });
    await exchange?.afterPlace(placed);
    const verb = exchange === undefined ? 'duplicated from' : 'placed in exchange for';
    await this.ports.activity.recordOrder(caller.scope, {
      action: ACTIVITY_ACTIONS.ORDER_CREATED,
      summary: `Order ${verb} ${source.orderNumber ?? source.id}`,
      storeId: source.storeId,
      diff: { codOrderId: toSnowflake(placed.id), from: null, to: 'Pending', changedFields: [] },
    });
    await this.ports.creator.assignCreator(caller.scope, { codOrderId: placed.id, storeId: source.storeId });
    return placed;
  }

  private async copyOf(caller: ActionCaller, order: ActionOrder): Promise<OrderCopy> {
    const copy = await this.ports.copies.find(caller.scope, order.id);
    if (copy === null) throw new OrderNotFoundError();
    return copy;
  }
}
