import { CodOrderReader, SaleableStockCheck } from '@cod/plugin-order-intake';
import { inOrderLockOrder, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  type Fulfillment,
  FulfillmentService,
  InsufficientStockOnHandError,
  isGraphQlErrorResult,
  manualFulfillmentHandler,
  Order,
  OrderService,
  type RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import type {
  DispatchOpening,
  DispatchOrder,
  OpenedOrder,
  OrderDispatchPort,
} from '../../application/dispatch/order-dispatch.port';
import { OrderNotFoundError } from '../../domain/errors';
import { OrderStoreChannels } from '../order-store-channels';
import { withOrderOpsAction } from './order-ops-action.context';
import { lockOrderRow, setTrackingCode } from './vendure-order-rows';

/** The method Vendure records on a fulfilment; the carrier itself is on the parcel. */
const FULFILMENT_METHOD = 'carrier';

/** The Vendure order a dispatch acts on and a context on its store's channel. */
interface DispatchTarget {
  readonly onStore: RequestContext;
  readonly orderId: string;
}

/** What Vendure refused, as an error: whatever it wrote so far must roll back with the caller's transaction. */
const refusedBy = (step: string, orderId: string, result: object): Error =>
  new Error(`Vendure refused to ${step} the fulfilment of order ${orderId}: ${JSON.stringify(result)}`);

const fulfilmentInputOf = (order: Order) => ({
  lines: order.lines
    .filter((line) => line.quantity > 0)
    .map((line) => ({ orderLineId: line.id, quantity: line.quantity })),
  handler: {
    code: manualFulfillmentHandler.code,
    arguments: [
      { name: 'method', value: FULFILMENT_METHOD },
      { name: 'trackingCode', value: '' },
    ],
  },
});

/**
 * {@link OrderDispatchPort} over Vendure's fulfilments, with its manual handler: our carriers are called by the
 * dispatch job, never by Vendure. The stock rows are locked in the shared order before Vendure writes them (D4967).
 */
@Injectable()
export class VendureOrderDispatch implements OrderDispatchPort {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly rows: CodOrderReader,
    private readonly stores: OrderStoreChannels,
    private readonly orders: OrderService,
    private readonly fulfilments: FulfillmentService,
    private readonly saleable: SaleableStockCheck,
    private readonly connection: TransactionalConnection,
  ) {}

  async lock(scope: TenantScope, order: DispatchOrder): Promise<void> {
    await this.lockOrder(await this.targetOf(scope, order));
  }

  async open(scope: TenantScope, order: DispatchOrder): Promise<DispatchOpening> {
    const target = await this.targetOf(scope, order);
    let opening: DispatchOpening = { kind: 'refused', reason: 'notConfirmed' };
    await inOrderLockOrder({
      orderRows: () => this.lockOrder(target),
      stock: async () => {
        const held = await this.orderOf(target);
        if (held.state === 'Confirmed') opening = await this.openFor(target, held);
      },
    });
    return opening;
  }

  async ship(scope: TenantScope, order: OpenedOrder & { readonly trackingNumber: string }): Promise<void> {
    const target = await this.targetOf(scope, order);
    const { onStore, orderId } = target;
    await this.lockOrder(target);
    const { id, state } = await this.fulfilmentOf(target, order.fulfilmentId);
    await setTrackingCode(this.connection, onStore, id, order.trackingNumber);
    if (state === 'Shipped') return;
    const result = await withOrderOpsAction({ orderId, actorKind: 'system' }, () =>
      this.orders.transitionFulfillmentToState(onStore, id, 'Shipped'),
    );
    if (isGraphQlErrorResult(result)) throw refusedBy('ship', orderId, result);
  }

  async release(scope: TenantScope, order: OpenedOrder): Promise<void> {
    const target = await this.targetOf(scope, order);
    await inOrderLockOrder({
      orderRows: () => this.lockOrder(target),
      stock: () => this.releaseFor(target, order.fulfilmentId),
    });
  }

  private async openFor(target: DispatchTarget, held: Order): Promise<DispatchOpening> {
    const { onStore, orderId } = target;
    const live = (await this.fulfilmentsOf(target)).filter((fulfilment) => fulfilment.state !== 'Cancelled');
    const whole = await this.wholeOf(target, held, live);
    if (whole !== undefined) return { kind: 'opened', fulfilmentId: String(whole.id) };
    if (live.length > 0) return { kind: 'refused', reason: 'partlyFulfilled' };
    await this.saleable.lockStockOf(onStore, held);
    const result = await this.orders.createFulfillment(onStore, fulfilmentInputOf(held));
    if (result instanceof InsufficientStockOnHandError) return { kind: 'refused', reason: 'stockShort' };
    if (isGraphQlErrorResult(result)) throw refusedBy('open', orderId, result);
    return { kind: 'opened', fulfilmentId: String(result.id) };
  }

  /** The one of `live` that holds every unit of the order. */
  private async wholeOf(
    { onStore }: DispatchTarget,
    { lines }: Order,
    live: readonly Fulfillment[],
  ): Promise<Fulfillment | undefined> {
    for (const fulfilment of live) {
      const held = await this.fulfilments.getFulfillmentLines(onStore, fulfilment.id);
      const unitsOf = new Map(held.map((line) => [String(line.orderLineId), line.quantity]));
      if (lines.every(({ id, quantity }) => quantity === (unitsOf.get(String(id)) ?? 0))) return fulfilment;
    }
    return undefined;
  }

  private async releaseFor(target: DispatchTarget, fulfilmentId: string): Promise<void> {
    const { onStore, orderId } = target;
    const { id, state } = await this.fulfilmentOf(target, fulfilmentId);
    if (state === 'Cancelled') return;
    if (state !== 'Pending') throw new Error(`The fulfilment of order ${orderId} is ${state}, not open`);
    await this.saleable.lockStockOf(onStore, await this.orderOf(target));
    const result = await this.orders.transitionFulfillmentToState(onStore, id, 'Cancelled');
    if (isGraphQlErrorResult(result)) throw refusedBy('release', orderId, result);
  }

  private async targetOf(scope: TenantScope, { codOrderId, storeId }: DispatchOrder): Promise<DispatchTarget> {
    const row = await this.rows.findById(scope, [storeId], codOrderId);
    if (row === null) throw new OrderNotFoundError();
    return { onStore: await this.stores.onStore(scope, storeId), orderId: row.orderId };
  }

  private lockOrder({ onStore, orderId }: DispatchTarget): Promise<void> {
    return lockOrderRow(this.connection, onStore, orderId);
  }

  private async orderOf({ onStore, orderId }: DispatchTarget): Promise<Order> {
    const order = await this.orders.findOne(onStore, orderId);
    if (order === undefined) throw new OrderNotFoundError();
    return order;
  }

  private fulfilmentsOf({ onStore, orderId }: DispatchTarget): Promise<Fulfillment[]> {
    return this.orders.getOrderFulfillments(onStore, new Order({ id: orderId }));
  }

  /** The order's own fulfilment: another order's id is not found, whatever the caller stored. */
  private async fulfilmentOf(target: DispatchTarget, fulfilmentId: string): Promise<Fulfillment> {
    const found = (await this.fulfilmentsOf(target)).find((fulfilment) => String(fulfilment.id) === fulfilmentId);
    if (found === undefined) throw new OrderNotFoundError();
    return found;
  }
}
