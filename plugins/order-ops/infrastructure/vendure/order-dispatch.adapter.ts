import { CodOrderReader } from '@cod/plugin-order-intake';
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
  PaymentService,
  type RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import type {
  DispatchOpening,
  DispatchOrder,
  OpenedOrder,
  OrderDispatchPort,
  ParcelMove,
  ParcelMoveResult,
} from '../../application/dispatch/order-dispatch.port';
import { OrderNotFoundError } from '../../domain/errors';
import { OrderStoreChannels } from '../order-store-channels';
import { withOrderOpsAction } from './order-ops-action.context';
import { OrderStockHold } from './order-stock-hold';
import { lockOrderRow, reopenAsShipped, setTrackingCode } from './vendure-order-rows';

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
    private readonly stock: OrderStockHold,
    private readonly connection: TransactionalConnection,
    private readonly payments: PaymentService,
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
        if (held.state === 'Confirmed') opening = await this.openFor(target, held, Boolean(order.trackingNumber));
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
    // Moved by hand already: the number is all that is left to add.
    if (state !== 'Pending') return;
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

  async deliver(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult> {
    const target = await this.targetOf(scope, move);
    await this.lockOrder(target);
    const held = await this.orderOf(target);
    // Marked delivered by hand already: the cash is still to settle, whoever moved the order.
    if (held.state === 'Delivered') await this.closePaymentsAs(target, move, 'settle');
    // A Confirmed order (fulfilment delivered by hand before the dispatch committed) waits for `closeDelivered`: left.
    if (held.state !== 'Shipped') return 'left';
    return withOrderOpsAction({ orderId: target.orderId, ...move.actor }, () => this.deliverHeld(target, held));
  }

  async closeDelivered(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult> {
    const target = await this.targetOf(scope, move);
    await this.lockOrder(target);
    const held = await this.orderOf(target);
    const live = held.state === 'Confirmed' ? await this.wholeLiveOf(target, held) : null;
    if (live === null) return 'left';
    return withOrderOpsAction({ orderId: target.orderId, ...move.actor }, async () => {
      for (const { id } of live) await reopenAsShipped(this.connection, target.onStore, id);
      await this.moveOrder(target, 'Shipped');
      return this.deliverHeld(target, held);
    });
  }

  async takeBack(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult> {
    const target = await this.targetOf(scope, move);
    await this.lockOrder(target);
    const { state } = await this.orderOf(target);
    if (state === 'Returned') await this.closePaymentsAs(target, move, 'cancel');
    if (state !== 'Shipped') return 'left';
    await withOrderOpsAction({ orderId: target.orderId, ...move.actor }, async () => {
      await this.moveOrder(target, 'Returned');
      await this.closePayments(target, 'cancel');
    });
    return 'moved';
  }

  async undispatch(scope: TenantScope, move: ParcelMove): Promise<ParcelMoveResult> {
    const target = await this.targetOf(scope, move);
    let result: ParcelMoveResult = 'left';
    await inOrderLockOrder({
      orderRows: () => this.lockOrder(target),
      stock: async () => {
        const held = await this.orderOf(target);
        if (held.state !== 'Shipped' && held.state !== 'Confirmed') return;
        await this.stock.lock(target.onStore, held);
        await withOrderOpsAction({ orderId: target.orderId, ...move.actor }, async () => {
          // Every live one, not only the parcel's: an admin may have replaced it, and it would hold the units.
          for (const { id, state } of await this.fulfilmentsOf(target)) {
            if (state !== 'Cancelled') await this.moveFulfilment(target, String(id), 'Cancelled');
          }
          if (held.state === 'Shipped') await this.moveOrder(target, 'Confirmed');
        });
        result = 'moved';
      },
    });
    return result;
  }

  /**
   * Delivers every shipped fulfilment, whichever one the parcel opened (an admin may have replaced it), then the order.
   * `left` when the live fulfilments do not hold every unit: an event must commit even when the order cannot follow.
   */
  private async deliverHeld(target: DispatchTarget, held: Order): Promise<ParcelMoveResult> {
    const live = await this.wholeLiveOf(target, held);
    if (live === null) return 'left';
    for (const fulfilment of live.filter(({ state }) => state === 'Shipped')) {
      await this.moveFulfilment(target, String(fulfilment.id), 'Delivered');
    }
    // Vendure moves a Shipped order itself with its last fulfilment.
    if ((await this.orderOf(target)).state !== 'Delivered') await this.moveOrder(target, 'Delivered');
    await this.closePayments(target, 'settle');
    return 'moved';
  }

  /** The live fulfilments when all left and hold, together, every unit of the order; else null. */
  private async wholeLiveOf(target: DispatchTarget, held: Order): Promise<readonly Fulfillment[] | null> {
    const live = (await this.fulfilmentsOf(target)).filter((fulfilment) => fulfilment.state !== 'Cancelled');
    const all = live.every(({ state }) => state === 'Shipped' || state === 'Delivered');
    return all && (await this.covers(target, held, live)) ? live : null;
  }

  /** True when `live` holds, together, every unit of the order. */
  private async covers({ onStore }: DispatchTarget, { lines }: Order, live: readonly Fulfillment[]): Promise<boolean> {
    const unitsOf = new Map<string, number>();
    for (const fulfilment of live) {
      for (const line of await this.fulfilments.getFulfillmentLines(onStore, fulfilment.id)) {
        const id = String(line.orderLineId);
        unitsOf.set(id, (unitsOf.get(id) ?? 0) + line.quantity);
      }
    }
    return live.length > 0 && lines.every(({ id, quantity }) => (unitsOf.get(String(id)) ?? 0) >= quantity);
  }

  private closePaymentsAs(target: DispatchTarget, { actor }: ParcelMove, how: 'settle' | 'cancel'): Promise<void> {
    return withOrderOpsAction({ orderId: target.orderId, ...actor }, () => this.closePayments(target, how));
  }

  private async moveFulfilment(
    { onStore, orderId }: DispatchTarget,
    fulfilmentId: string,
    to: 'Delivered' | 'Cancelled',
  ): Promise<void> {
    const result = await this.orders.transitionFulfillmentToState(onStore, fulfilmentId, to);
    if (isGraphQlErrorResult(result)) throw refusedBy(`move to ${to}`, orderId, result);
  }

  private async moveOrder(
    { onStore, orderId }: DispatchTarget,
    to: 'Shipped' | 'Delivered' | 'Returned' | 'Confirmed',
  ): Promise<void> {
    const result = await this.orders.transitionToState(onStore, orderId, to);
    if (isGraphQlErrorResult(result)) throw new Error(`Vendure refused to move order ${orderId} to ${to}`);
  }

  /** The cash on delivery is collected, or never will be (ADR 0009 §4). */
  private async closePayments({ onStore, orderId }: DispatchTarget, how: 'settle' | 'cancel'): Promise<void> {
    for (const payment of await this.orders.getOrderPayments(onStore, orderId)) {
      if (payment.state !== 'Authorized') continue;
      const result = await (how === 'settle'
        ? this.payments.settlePayment(onStore, payment.id)
        : this.payments.cancelPayment(onStore, payment.id));
      if (isGraphQlErrorResult(result)) throw new Error(`Vendure refused to ${how} the payment of order ${orderId}`);
    }
  }

  private async openFor(target: DispatchTarget, held: Order, atCarrier: boolean): Promise<DispatchOpening> {
    const { onStore, orderId } = target;
    const live = (await this.fulfilmentsOf(target)).filter((fulfilment) => fulfilment.state !== 'Cancelled');
    const whole = await this.wholeOf(target, held, live);
    if (whole?.state === 'Pending') return { kind: 'opened', fulfilmentId: String(whole.id) };
    if (live.length > 0) return { kind: 'refused', reason: 'partlyFulfilled' };
    // A carrier that has the parcel is never refused, but the units still free are held for it first.
    if (!(await this.stock.holdAll(onStore, held)) && !atCarrier) return { kind: 'refused', reason: 'stockShort' };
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
    if (state !== 'Pending') return;
    await this.stock.lock(onStore, await this.orderOf(target));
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
