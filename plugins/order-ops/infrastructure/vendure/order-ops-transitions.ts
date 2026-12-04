import { SaleableStockCheck } from '@cod/plugin-order-intake';
import { Injectable } from '@nestjs/common';
import {
  type Order,
  type OrderState,
  type OrderTransitionData,
  type RequestContext,
  StockMovementService,
} from '@vendure/core';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { isCodOrderState, type StockEffect, stockEffectOf } from '../../domain/order-moves';
import { currentOrderOpsAction } from './order-ops-action.context';
import { OrderMoveRecorder } from './order-move-recorder';

/** The lines that still hold units: a line Vendure's own `cancelOrder` set to 0 has nothing allocated. */
const heldLinesOf = (order: Order) =>
  order.lines.filter((line) => line.quantity > 0).map((line) => ({ orderLineId: line.id, quantity: line.quantity }));

/**
 * The guard and the effects of the COD order process (ADR 0009 §1): what `onTransitionStart` refuses, and what
 * `onTransitionEnd` does in the transition's own transaction (stock, then {@link OrderMoveRecorder}). A throw from the
 * effects rolls the transition back with them; nothing is swallowed.
 */
@Injectable()
export class OrderOpsTransitions {
  constructor(
    private readonly stock: StockMovementService,
    private readonly saleable: SaleableStockCheck,
    private readonly recorder: OrderMoveRecorder,
  ) {}

  /**
   * The refusal code of a restore (`Cancelled → Pending`) that cannot happen, or undefined to let the move run: every
   * line was cancelled by Vendure's `cancelOrder`, or a line's variant no longer has its units (D4112). The legal
   * moves themselves are the merged transitions; the confirm checks run in the confirm use case, not here.
   */
  async refusalOf(from: OrderState, to: OrderState, { ctx, order }: OrderTransitionData): Promise<string | undefined> {
    if (from !== 'Cancelled' || to !== 'Pending') return undefined;
    if (heldLinesOf(order).length === 0) return ORDER_OPS_ERROR_CODES.RESTORE_LINES_CANCELLED;
    return (await this.saleable.isSaleable(ctx, order)) ? undefined : ORDER_OPS_ERROR_CODES.RESTORE_OUT_OF_STOCK;
  }

  /**
   * The effects of a move between two read-model states. Placement (from `ArrangingPayment` or `PaymentAuthorized`)
   * is intake's, so it is skipped (D4107), as is every move of a cart.
   */
  async afterMove(from: OrderState, to: OrderState, { ctx, order }: OrderTransitionData): Promise<void> {
    if (!isCodOrderState(from) || !isCodOrderState(to)) return;
    await this.moveStock(ctx, order, stockEffectOf(from, to));
    const move = { orderId: String(order.id), from, to, at: new Date(), action: currentOrderOpsAction() };
    await this.recorder.record(ctx, order, move);
  }

  /** Releases or re-allocates only the lines that hold units, so a Vendure-cancelled line is never released twice. */
  private async moveStock(ctx: RequestContext, order: Order, effect: StockEffect): Promise<void> {
    const lines = heldLinesOf(order);
    if (effect === 'none' || lines.length === 0) return;
    if (effect === 'release') await this.stock.createReleasesForOrderLines(ctx, lines);
    else await this.stock.createAllocationsForOrderLines(ctx, lines);
  }
}
