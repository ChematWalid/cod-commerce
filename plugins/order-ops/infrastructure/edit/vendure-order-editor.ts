import { heldUnitsOfLines, isPackContentLine, StockRowLocks, stockUnitsOf } from '@cod/plugin-order-intake';
import { cartLineKeyOf, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  type Order,
  type OrderLine,
  OrderModifier,
  OrderService,
  type Payment,
  Logger,
  ProductVariantService,
  type RequestContext,
  StockMovementService,
  TransactionalConnection,
} from '@vendure/core';
import type { LockedOrder, OrderEditor, OrderLinesEdit } from '../../application/edit/ports';
import {
  addedUnitsOf,
  type KeyedQuantity,
  type LineChange,
  lineChangesOf,
  stockChangeOf,
  type TargetLine,
  touchedVariantsOf,
  vendureLinesOf,
} from '../../domain/edit/cart';
import { OrderEditRefusedError } from '../../domain/edit/errors';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderNotFoundError } from '../../domain/errors';
import { OrderStoreChannels } from '../order-store-channels';
import { lockOrderRow, setPaymentAmount } from '../vendure/vendure-order-rows';

/** Payment states that hold no money claim: the order's one COD payment is any other. */
const DEAD_PAYMENT_STATES: ReadonlySet<string> = new Set(['Cancelled', 'Declined', 'Error']);
const AUTHORIZED = 'Authorized';
const LOG_CONTEXT = 'OrderEdit';

const keyedOf = (line: OrderLine): KeyedQuantity => ({
  variantId: String(line.productVariantId),
  giftOfferId: line.customFields.giftOfferId ?? null,
  addonOfferId: line.customFields.addonOfferId ?? null,
  parentVariantId: line.customFields.addonParentVariantId ?? null,
  quantity: line.quantity,
});

const soldLinesOf = (order: Order): OrderLine[] => order.lines.filter((line) => !isPackContentLine(line));

const livePaymentsOf = (payments: readonly Payment[]) =>
  payments.filter((payment) => !DEAD_PAYMENT_STATES.has(payment.state));

/**
 * {@link OrderEditor} as a guarded direct edit of the Vendure order (D4302 path b, proven by the Task 4 spike), on
 * the order's store channel in the caller's transaction: lock, stock check before any write, order fields, lines with
 * exactly the stock delta, Vendure's own recalculation, the total check, the COD payment's amount. An edit is not a
 * move: no transition runs, so S1's hooks see nothing. Vendure still publishes `OrderEvent('updated')`, `OrderLineEvent`
 * and `StockMovementEvent`; nothing subscribes to them as a move.
 */
@Injectable()
export class VendureOrderEditor implements OrderEditor {
  // eslint-disable-next-line max-params -- Vendure's order, line, stock and payment services, each one job
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly stores: OrderStoreChannels,
    private readonly orders: OrderService,
    private readonly modifier: OrderModifier,
    private readonly variants: ProductVariantService,
    private readonly stockRows: StockRowLocks,
    private readonly stock: StockMovementService,
  ) {}

  async lock(scope: TenantScope, storeId: string, orderId: string, forUpdate: boolean): Promise<LockedOrder> {
    const ctx = await this.stores.onStore(scope, storeId);
    if (forUpdate) await lockOrderRow(this.connection, ctx, orderId);
    const order = await this.orderOf(ctx, orderId);
    const fulfilments = await this.orders.getOrderFulfillments(ctx, order);
    const payments = livePaymentsOf(await this.orders.getOrderPayments(ctx, orderId));
    return {
      quotedShipping: order.customFields.quotedShipping ?? order.shippingWithTax,
      hasLiveFulfilment: fulfilments.some((fulfilment) => fulfilment.state !== 'Cancelled'),
      paymentEditable: payments.length === 1 && payments[0]?.state === AUTHORIZED,
      quoteDiscounts: order.customFields.quoteDiscounts ?? null,
      variantIds: [...stockUnitsOf(order).keys()],
    };
  }

  async lockStock(scope: TenantScope, storeId: string, variantIds: Iterable<string>): Promise<void> {
    await this.stockRows.lockForOrder(await this.stores.onStore(scope, storeId), variantIds);
  }

  async apply(scope: TenantScope, storeId: string, orderId: string, edit: OrderLinesEdit): Promise<void> {
    const ctx = await this.stores.onStore(scope, storeId);
    const held = await this.orderOf(ctx, orderId);
    const targets = vendureLinesOf(edit.lines);
    const changes = await this.lockedStockChangesOf(ctx, held, targets);
    await this.assertStock(ctx, changes);
    // `applyPriceAdjustments` saves lines but not the order's custom fields: write them first (D4302 gotcha 2).
    const quoteDiscounts = edit.quoteDiscounts === '[]' ? null : edit.quoteDiscounts;
    await this.orders.updateCustomFields(ctx, orderId, { quotedShipping: edit.quotedShipping, quoteDiscounts });
    const order = await this.orderOf(ctx, orderId);
    const lines = await this.applyLines(ctx, order, targets, changes);
    const priced = await this.orders.applyPriceAdjustments(ctx, order, lines);
    if (priced.totalWithTax !== edit.expectedTotal) {
      const totals = `${String(priced.totalWithTax)}, expected ${String(edit.expectedTotal)}`;
      Logger.warn(`Edited order ${orderId} recalculated to ${totals}; edit rolled back`, LOG_CONTEXT);
      throw new OrderEditRefusedError(C.ORDER_CHANGED);
    }
    await this.followPayment(ctx, orderId, priced.totalWithTax);
  }

  private async lockedStockChangesOf(
    ctx: RequestContext,
    order: Order,
    targets: readonly TargetLine[],
  ): Promise<LineChange[]> {
    const live = soldLinesOf(order).filter((line) => line.quantity > 0);
    const wanted = lineChangesOf(live.map(keyedOf), targets);
    await this.stockRows.lockForOrder(ctx, touchedVariantsOf(wanted));
    const held = await heldUnitsOfLines(
      this.connection,
      ctx,
      live.map(({ id }) => id),
    );
    return wanted.map((change) => {
      const line = live.find((candidate) => cartLineKeyOf(keyedOf(candidate)) === cartLineKeyOf(change));
      return stockChangeOf(change, line === undefined ? 0 : (held.get(String(line.id)) ?? 0));
    });
  }

  private async assertStock(ctx: RequestContext, changes: readonly LineChange[]): Promise<void> {
    for (const [variantId, units] of addedUnitsOf(changes)) {
      const variant = await this.variants.findOne(ctx, variantId);
      const saleable =
        variant === undefined ? 0 : await this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true });
      if (saleable < units) throw new OrderEditRefusedError(C.ORDER_OUT_OF_STOCK);
    }
  }

  /**
   * Moves each changed line (releases first, so units one line frees can go to another) and gives every target line
   * today's quoted unit price; a dropped line stays at quantity 0 with its units released, as Vendure's cancel leaves it.
   */
  private async applyLines(
    ctx: RequestContext,
    order: Order,
    targets: readonly TargetLine[],
    changes: readonly LineChange[],
  ): Promise<OrderLine[]> {
    const touched = new Set<OrderLine>();
    for (const change of [...changes].sort((left, right) => left.to - left.from - (right.to - right.from))) {
      const line = await this.lineFor(ctx, order, change);
      await this.moveStock(ctx, line, change);
      line.quantity = change.to;
      // An order discount's share is divided by max(orderPlacedQuantity, quantity) (D4302 gotcha 1).
      line.orderPlacedQuantity = change.to;
      touched.add(line);
    }
    for (const target of targets) {
      const line = await this.lineFor(ctx, order, target);
      line.customFields.quotedUnitPrice = target.unitPrice;
      touched.add(line);
    }
    return [...touched];
  }

  /** The order's line of `identity`'s key, preferring one that holds units; a new line when it has none. */
  private async lineFor(ctx: RequestContext, order: Order, identity: LineChange | TargetLine): Promise<OrderLine> {
    const key = cartLineKeyOf(identity);
    const same = soldLinesOf(order).filter((line) => cartLineKeyOf(keyedOf(line)) === key);
    const found = same.find((line) => line.quantity > 0) ?? same[0];
    if (found !== undefined) return found;
    return this.modifier.getOrCreateOrderLine(ctx, order, identity.variantId, {
      giftOfferId: identity.giftOfferId,
      addonOfferId: identity.addonOfferId,
      addonParentVariantId: identity.parentVariantId,
      isPackContent: null,
    });
  }

  /** Allocates the units a line gains; releases those it loses, already capped at what it holds. */
  private async moveStock(ctx: RequestContext, line: OrderLine, { from, to }: LineChange): Promise<void> {
    const delta = to - from;
    if (delta > 0) await this.stock.createAllocationsForOrderLines(ctx, [{ orderLineId: line.id, quantity: delta }]);
    if (delta < 0) await this.stock.createReleasesForOrderLines(ctx, [{ orderLineId: line.id, quantity: -delta }]);
  }

  /** The order's one `Authorized` COD payment follows the new total; anything else rolls the edit back. */
  private async followPayment(ctx: RequestContext, orderId: string, amount: number): Promise<void> {
    const [payment, ...others] = livePaymentsOf(await this.orders.getOrderPayments(ctx, orderId));
    if (payment === undefined || others.length > 0 || payment.state !== AUTHORIZED) {
      throw new OrderEditRefusedError(C.EDIT_PAYMENT_LOCKED);
    }
    await setPaymentAmount(this.connection, ctx, payment.id, amount);
  }

  private async orderOf(ctx: RequestContext, orderId: string): Promise<Order> {
    const order = await this.orders.findOne(ctx, orderId);
    if (order === undefined) throw new OrderNotFoundError();
    return order;
  }
}
