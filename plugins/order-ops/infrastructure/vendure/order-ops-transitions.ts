import { heldUnitsOfLines, SaleableStockCheck } from '@cod/plugin-order-intake';
import { inOrderLockOrder } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import {
  type Order,
  OrderService,
  type OrderState,
  type OrderTransitionData,
  type RequestContext,
  StockMovementService,
  TransactionalConnection,
} from '@vendure/core';
import { RESTORE_REFUSAL_OF } from '../../domain/restore-bar';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { OrderMoveRefusedError } from '../../domain/errors';
import { ORDER_OPS_SIGNALS, type OrderMoveSignals } from '../../domain/ports/order-signals.port';
import { ORDER_OPS_SPANS } from '../../domain/signals/constants';
import {
  isCodOrderState,
  type OrderOpsAction,
  type StockEffect,
  SYSTEM_ACTION,
  stockEffectOf,
} from '../../domain/order-moves';
import { currentOrderOpsAction } from './order-ops-action.context';
import { OrderMoveRecorder } from './order-move-recorder';
import { OrderMoveUses } from './order-move-uses';
import { lockOrderRow } from './vendure-order-rows';

/** The lines that still hold units: a line Vendure's own `cancelOrder` set to 0 has nothing allocated. */
const heldLinesOf = (order: Order) =>
  order.lines.filter((line) => line.quantity > 0).map((line) => ({ orderLineId: line.id, quantity: line.quantity }));

/**
 * The use case's action for this order; else an administrator's own call (a superadmin) as staff with no id, since
 * `actorId` holds administrator ids and the session only names a user; else the platform's.
 */
function actionOf(ctx: RequestContext, orderId: string): OrderOpsAction {
  const action = currentOrderOpsAction(orderId);
  if (action !== SYSTEM_ACTION || ctx.activeUserId === undefined) return action;
  return { actorKind: 'staff', actorId: null };
}

/**
 * The guard and the effects of the COD order process (ADR 0009 §1): what `onTransitionStart` refuses, and what
 * `onTransitionEnd` does in the transition's own transaction (offer uses, stock, then {@link OrderMoveRecorder}). A throw from the
 * effects rolls the transition back with them; nothing is swallowed.
 */
@Injectable()
export class OrderOpsTransitions {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator, the signals the last
  constructor(
    private readonly stock: StockMovementService,
    private readonly saleable: SaleableStockCheck,
    private readonly orders: OrderService,
    private readonly recorder: OrderMoveRecorder,
    private readonly uses: OrderMoveUses,
    private readonly connection: TransactionalConnection,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: Pick<OrderMoveSignals, 'traced' | 'restoreRefused'>,
  ) {}

  /**
   * The refusal code of a move that cannot happen, or undefined to let it run: a cancel or un-confirm while a
   * fulfilment holds the units, or a restore (`Cancelled → Pending`) whose lines Vendure's `cancelOrder` cancelled, or
   * of an order merged into another (D4810) or of an exchange (D5317). It takes no lock: the restore's stock check runs
   * in {@link afterMove}, after the counters (D4968). The legal moves themselves are the merged transitions; the confirm
   * checks run in the confirm use case, not here.
   */
  async refusalOf(from: OrderState, to: OrderState, { ctx, order }: OrderTransitionData): Promise<string | undefined> {
    if (
      (from === 'Delivered' || from === 'Returned') &&
      currentOrderOpsAction(String(order.id)).reopensEnded !== true
    ) {
      return ORDER_OPS_ERROR_CODES.ORDER_ENDED;
    }
    const holding = await this.shipmentRefusalOf(from, to, ctx, order);
    if (holding !== undefined) return holding;
    return from === 'Cancelled' && to === 'Pending' ? this.restoreRefusalOf(ctx, order) : undefined;
  }

  private async shipmentRefusalOf(
    from: OrderState,
    to: OrderState,
    ctx: RequestContext,
    order: Order,
  ): Promise<string | undefined> {
    if (await this.parcelAwaitsAnswer(from, to, ctx, order)) return ORDER_OPS_ERROR_CODES.PARCEL_IN_DOUBT;
    if (await this.isReturnOfNothing(from, to, ctx, order)) return ORDER_OPS_ERROR_CODES.SHIPMENT_MISSING;
    const holding = await this.holdingStatesOf(from, to, ctx, order);
    if (holding.length === 0) return undefined;
    const isOfParcel = holding.includes('Pending') && (await this.recorder.hasUnsettledParcel(ctx, order));
    return isOfParcel ? ORDER_OPS_ERROR_CODES.PARCEL_IN_DOUBT : ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST;
  }

  private async restoreRefusalOf(ctx: RequestContext, order: Order): Promise<string | undefined> {
    if (await this.recorder.isMergedAway(ctx, order)) return ORDER_OPS_ERROR_CODES.ORDER_MERGE_RESTORE_REFUSED;
    const madeFor = await this.recorder.madeForOf(ctx, order);
    if (madeFor !== null) return RESTORE_REFUSAL_OF[madeFor];
    return heldLinesOf(order).length === 0 ? ORDER_OPS_ERROR_CODES.RESTORE_LINES_CANCELLED : undefined;
  }

  /**
   * The effects of a move between two read-model states. Placement (from `ArrangingPayment` or `PaymentAuthorized`)
   * is intake's, so it is skipped (D4107), as is every move of a cart. The offer uses move with the stock (D4900) in
   * the shared lock order (D4967): the order row (before `appliedOffers` is read, issue 594), the counters, then the
   * stock, where a restore re-checks the units (D4112).
   *
   * @throws {OrderMoveRefusedError} `RESTORE_OFFER_LIMIT` or `RESTORE_OUT_OF_STOCK`; the move rolls back with it.
   */
  async afterMove(from: OrderState, to: OrderState, { ctx, order }: OrderTransitionData): Promise<void> {
    if (!isCodOrderState(from) || !isCodOrderState(to)) return;
    const effect = stockEffectOf(from, to);
    try {
      await inOrderLockOrder({
        orderRows: () => lockOrderRow(this.connection, ctx, order.id),
        counters: () => this.uses.move(ctx, order, effect),
        stock: () => this.moveStock(ctx, order, effect),
      });
    } catch (error: unknown) {
      if (error instanceof OrderMoveRefusedError) this.signals.restoreRefused(error.code);
      throw error;
    }
    const orderId = String(order.id);
    const move = { orderId, from, to, at: new Date(), action: actionOf(ctx, orderId) };
    await this.signals.traced(ORDER_OPS_SPANS.transition, () => this.recorder.record(ctx, order, move), { from, to });
  }

  /**
   * The live fulfilments' states when the move would release or keep allocated units a live fulfilment already sold: Vendure records the sale
   * when the fulfilment goes `Pending` (the order stays `Confirmed`), and our release does not net it out. Cancelling
   * the fulfilment first restores the allocation, after which the move is correct. A Vendure-native cancel zeroed the
   * lines and netted the stock itself, so it is let through.
   */
  private async holdingStatesOf(
    from: OrderState,
    to: OrderState,
    ctx: RequestContext,
    order: Order,
  ): Promise<readonly string[]> {
    const cancels = to === 'Cancelled' && isCodOrderState(from) && heldLinesOf(order).length > 0;
    const unconfirms = from === 'Confirmed' && to === 'Pending';
    if (!cancels && !unconfirms && !(from === 'Shipped' && to === 'Confirmed')) return [];
    const fulfilments = await this.orders.getOrderFulfillments(ctx, order);
    return fulfilments.map(({ state }) => state).filter((state) => state !== 'Cancelled');
  }

  private async parcelAwaitsAnswer(
    from: OrderState,
    to: OrderState,
    ctx: RequestContext,
    order: Order,
  ): Promise<boolean> {
    const cancels = to === 'Cancelled' && isCodOrderState(from);
    const unconfirms = from === 'Confirmed' && to === 'Pending';
    return (cancels || unconfirms) && this.recorder.hasUnsettledParcel(ctx, order);
  }

  private async isReturnOfNothing(
    from: OrderState,
    to: OrderState,
    ctx: RequestContext,
    order: Order,
  ): Promise<boolean> {
    if (from !== 'Shipped' || to !== 'Returned') return false;
    const fulfilments = await this.orders.getOrderFulfillments(ctx, order);
    return fulfilments.every((fulfilment) => fulfilment.state === 'Cancelled');
  }

  /** The held lines, each no larger than what it holds allocated: an allocation may have been capped by stock. */
  private async releasableOf(ctx: RequestContext, order: Order) {
    const lines = heldLinesOf(order);
    const held = await heldUnitsOfLines(
      this.connection,
      ctx,
      lines.map(({ orderLineId }) => orderLineId),
    );
    return lines
      .map(({ orderLineId, quantity }) => ({
        orderLineId,
        quantity: Math.min(quantity, held.get(String(orderLineId)) ?? 0),
      }))
      .filter(({ quantity }) => quantity > 0);
  }

  /**
   * Releases or re-allocates only the lines that hold units, so a Vendure-cancelled line is never released twice. Both
   * first lock the stock rows in ascending variant id (D4967); a re-allocation also checks the units under them.
   */
  private async moveStock(ctx: RequestContext, order: Order, effect: StockEffect): Promise<void> {
    const lines = heldLinesOf(order);
    if (effect === 'none' || lines.length === 0) return;
    if (effect === 'release') {
      await this.saleable.lockStockOf(ctx, order);
      const releasable = await this.releasableOf(ctx, order);
      if (releasable.length > 0) await this.stock.createReleasesForOrderLines(ctx, releasable);
      return;
    }
    if (!(await this.saleable.isSaleable(ctx, order))) {
      throw new OrderMoveRefusedError(ORDER_OPS_ERROR_CODES.RESTORE_OUT_OF_STOCK);
    }
    await this.stock.createAllocationsForOrderLines(ctx, lines);
  }
}
